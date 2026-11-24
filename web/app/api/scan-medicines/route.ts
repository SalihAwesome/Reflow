import { isJpeg, readBoxForm } from '../../../lib/ai/read-box-handler';
import { inspectBox, scanPatient } from '../../../lib/reading/scan-server';
import { stageConfirmedScan } from '../../../lib/reading/scan-submission';

export const maxDuration = 60;
const headers = { 'cache-control': 'no-store' };
const error = (status: number) => new Response(null, { status, headers });

export async function POST(request: Request) {
  try {
    const patient = await scanPatient();
    if (!patient) return error(403);
    const input = await readBoxForm(request);
    if (input.kind !== 'form') return error(input.kind === 'too-large' ? 413 : 400);
    const photo = input.form.get('photo');
    const barcode = input.form.get('barcode');
    if (!(photo instanceof Blob) || (barcode !== null && typeof barcode !== 'string')) return error(400);
    const jpeg = new Uint8Array(await photo.arrayBuffer());
    if (!isJpeg(jpeg)) return error(415);
    const result = await inspectBox(jpeg, patient.id, barcode, input.form.get('codeConflict') === 'true');
    return Response.json(result, { headers });
  } catch {
    return error(503);
  }
}

export async function PUT(request: Request) {
  try {
    const patient = await scanPatient();
    if (!patient) return error(403);
    const input = await readBoxForm(request);
    if (input.kind !== 'form') return error(input.kind === 'too-large' ? 413 : 400);
    const result = await stageConfirmedScan(input.form, patient);
    return error(result === 'saved' ? 204 : result === 'invalid' ? 400 : 503);
  } catch {
    return error(503);
  }
}
