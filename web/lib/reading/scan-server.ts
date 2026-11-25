import 'server-only';

import { decode } from 'jpeg-js';
import { createModelClient } from '../ai/client';
import { readBoxPhoto } from '../ai/box-reader';
import { wallTime } from '../clock';
import { parseGtin } from '../contracts/gtin';
import { canScan } from '../onboarding/model';
import { loadOnboarding } from '../onboarding/server';
import { decodePixels } from './barcode';
import { matchEvidence } from './match-box';
import { photoHash, sealScan, type ScanEvidence } from './scan-receipt';

export async function scanPatient() {
  const state = await loadOnboarding();
  if (state.kind !== 'ready' || !state.patient || !canScan(state)) return null;
  return { id: state.patient.id, fake: state.fake };
}

export async function inspectBox(photo: Uint8Array, patientId: string, browserBarcode: string | null, browserConflict: boolean) {
  // Decode the uploaded bytes too. The browser result can detect a disagreement,
  // but only a code read from this upload can establish a barcode-only match.
  const pixels = decode(photo, { useTArray: true, maxResolutionInMP: 8, maxMemoryUsageInMB: 64 });
  const detected = decodePixels(pixels);
  const barcode = detected.kind === 'code' ? detected.gtin : null;
  const reported = browserBarcode === null ? null : parseGtin(browserBarcode);
  const codeConflict = browserConflict || (detected.kind === 'no-code' && detected.reason === 'conflicting-gtins')
    || (browserBarcode !== null && (reported === null || (barcode !== null && reported !== barcode)));
  const client = createModelClient();
  let ai: ScanEvidence['ai'] = { error: 'ai-not-configured' };
  let partial: ScanEvidence['partial'] = null;
  if (client) {
    try {
      ai = await readBoxPhoto(photo, {
        client, now: () => new Date(wallTime()), log: (entry) => {
          if (entry.event === 'box-extraction' && entry.outcome === 'unreadable') partial = entry.fields;
          console.info(JSON.stringify(entry));
        },
      });
    } catch {
      ai = { error: 'ai-unavailable' };
    }
  }
  const evidence: ScanEvidence = { patientId, photoHash: photoHash(photo), barcode, browserBarcode: reported, codeConflict, ai, partial };
  const match = matchEvidence(evidence);
  const receipt = sealScan(evidence);
  return match.kind === 'matched'
    ? { kind: match.kind, productId: match.productId, receipt }
    : { kind: match.kind, receipt };
}
