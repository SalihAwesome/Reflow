import 'server-only';

import { createHash, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { drugCatalog } from '../contracts/drugs';
import { requestSupabaseAsService } from '../supabase/session';
import { isJpeg } from '../ai/read-box-handler';
import { matchesDemoSelection, matchEvidence } from './match-box';
import { openScan, photoHash } from './scan-receipt';

const entered = z.string().trim().min(1).max(200).nullable();
const input = z.strictObject({
  patientId: z.uuid(),
  scanId: z.uuid(),
  selections: z.array(z.strictObject({
    productId: z.string().nullable(),
    source: z.enum(['camera', 'manual', 'cache']),
    answer: z.enum(['yes', 'no', 'unreadable']),
    strength: entered,
    frequency: entered,
    receipt: z.string().min(1).nullable(),
  })).min(1),
});

function exactId(scanId: string, index: number) {
  const bytes = createHash('sha256').update(scanId).update(':').update(String(index)).digest('hex').slice(0, 32);
  return `${bytes.slice(0, 8)}-${bytes.slice(8, 12)}-8${bytes.slice(13, 16)}-8${bytes.slice(17, 20)}-${bytes.slice(20)}`;
}

function dailyFrequency(frequency: string | null) {
  const digits = frequency?.replace(/[٠-٩۰-۹]/gu, (digit) => String(
    '٠١٢٣٤٥٦٧٨٩'.includes(digit) ? '٠١٢٣٤٥٦٧٨٩'.indexOf(digit) : '۰۱۲۳۴۵۶۷۸۹'.indexOf(digit),
  ));
  if (!digits || !/^\d+$/u.test(digits)) return null;
  const value = Number(digits);
  return value > 0 && value <= 2147483647 ? value : null;
}

async function photoRequest(path: string, method: 'POST' | 'DELETE', body: Blob | string, contentType: string) {
  const endpoint = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!endpoint || !key) return false;
  const headers = new Headers({ apikey: key, 'content-type': contentType });
  if (!key.startsWith('sb_secret_')) headers.set('Authorization', 'Bearer ' + key);
  const objectPath = path ? '/storage/v1/object/box-photos/' + path : '/storage/v1/object/box-photos';
  const response = await fetch(new URL(objectPath, endpoint), {
    method, headers, body, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(15_000),
  });
  return response.ok;
}

async function cleanPhotos(patientId: string, completedAttempt: string[]) {
  try {
    const lookup = await requestSupabaseAsService('/rest/v1/rpc/scan_photos_to_clean', {
      expected_patient: patientId, completed_attempt: completedAttempt,
    });
    if (!lookup.ok) return;
    const paths = z.array(z.string()).parse(await lookup.json());
    for (let offset = 0; offset < paths.length; offset += 1000) {
      const batch = paths.slice(offset, offset + 1000);
      if (!await photoRequest('', 'DELETE', JSON.stringify({ prefixes: batch }), 'application/json')) return;
      await requestSupabaseAsService('/rest/v1/rpc/complete_scan_photo_cleanup', {
        expected_patient: patientId, paths: batch,
      });
    }
  } catch {
    // The reservation remains available for the next cleanup attempt.
  }
}

export async function stageConfirmedScan(form: FormData, patient: { id: string; fake: boolean }) {
  const payload = form.get('selections');
  if (typeof payload !== 'string') return 'invalid';
  let json: unknown;
  try { json = JSON.parse(payload); } catch { return 'invalid'; }
  const parsed = input.safeParse(json);
  if (!parsed.success || parsed.data.patientId !== patient.id) return 'invalid';
  const { selections, scanId } = parsed.data;
  const uploads: { path: string; photo: Blob }[] = [];
  const records = [];
  for (const [index, selection] of selections.entries()) {
    const { source, answer, strength, frequency, receipt, productId } = selection;
    const product = drugCatalog.drugs.find((drug) => drug.id === productId);
    if ((productId !== null && !product) || (source === 'cache' && (!patient.fake || !product?.demo))) return 'invalid';
    if (source !== 'camera' && (receipt !== null || answer === 'unreadable' || !product)) return 'invalid';
    const evidence = receipt === null ? null : openScan(receipt, patient.id);
    if (source === 'camera' && !evidence) return 'invalid';
    const match = evidence && matchEvidence(evidence);
    const id = exactId(scanId, index);
    let photoPath: string | null = null;
    if (evidence) {
      const photo = form.get('photo-' + index);
      if (!(photo instanceof Blob)) return 'invalid';
      const bytes = new Uint8Array(await photo.arrayBuffer());
      if (!isJpeg(bytes) || photoHash(bytes) !== evidence.photoHash) return 'invalid';
      if (match?.kind === 'matched' ? match.productId !== productId || answer === 'unreadable'
        : answer !== 'unreadable' && !product) return 'invalid';
      photoPath = `${patient.id}/${randomUUID()}.jpg`;
      uploads.push({ path: photoPath, photo });
    }
    const matched = match ? match.kind === 'matched' : product && matchesDemoSelection(product, patient.fake);
    const confirmed = answer === 'yes' && matched && product !== undefined;
    const unmatchedSelection = source === 'manual' && (!patient.fake || !product?.demo)
      ? 'manual-selection' : 'catalog-incomplete';
    const reason = answer === 'no' ? 'patient-rejected' : match?.kind === 'unconfirmed' ? match.reason : unmatchedSelection;
    const knownStrength = confirmed ? product.strength.value : null;
    records.push({
      id, productId, source, answer, strength, frequency,
      strengthSource: strength === null ? null : 'patient-entered',
      frequencySource: frequency === null ? null : 'patient-entered',
      result: confirmed ? 'confirmed' : reason,
      timesPerDay: dailyFrequency(frequency),
      catalogStrength: knownStrength ? `${knownStrength.amount} ${knownStrength.unit}` : null,
      ingredient: confirmed ? product.activeIngredient.value : null,
      form: confirmed ? product.form.value : null,
      confidence: match?.kind === 'matched' ? match.confidence : null,
      photoPath,
      readings: evidence && {
        photoHash: evidence.photoHash, barcode: evidence.barcode, browserBarcode: evidence.browserBarcode,
        codeConflict: evidence.codeConflict, ai: evidence.ai, partial: evidence.partial,
      },
    });
  }
  const existing = await requestSupabaseAsService('/rest/v1/rpc/confirmed_scan_exists', {
    expected_patient: patient.id, scan_id: scanId, selections: records,
  });
  if (!existing.ok) return 'unavailable';
  if (await existing.json() === true) {
    await cleanPhotos(patient.id, []);
    return 'saved';
  }
  const paths = uploads.map(({ path }) => path);
  if (paths.length > 0) {
    const reservation = await requestSupabaseAsService('/rest/v1/rpc/reserve_scan_photos', {
      expected_patient: patient.id, paths,
    });
    if (!reservation.ok) return 'unavailable';
  }
  try {
    for (const { path, photo } of uploads) {
      if (!await photoRequest(path, 'POST', photo, 'image/jpeg')) {
        await cleanPhotos(patient.id, paths);
        return 'unavailable';
      }
    }
  } catch {
    // If Storage timed out, its upload may finish after this request ends.
    return 'unavailable';
  }
  const response = await requestSupabaseAsService('/rest/v1/rpc/stage_confirmed_patient_scan', {
    expected_patient: patient.id, scan_id: scanId, selections: records,
  });
  if (response.ok || response.status < 500) await cleanPhotos(patient.id, paths);
  return response.ok ? 'saved' : 'unavailable';
}
