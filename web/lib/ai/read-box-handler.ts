import 'server-only';
import { boxReadingConfig } from '../reading/box-reading-config';
import type { ReadBoxError } from '../reading/box-reading-response';
import { readBoxPhoto, type ExtractionLogEntry } from './box-reader';
import type { ModelClient } from './client';

export type HandlerDeps = {
  getClient: () => ModelClient | null;
  now: () => Date;
  log: (entry: ExtractionLogEntry) => void;
};

const noStore = { 'cache-control': 'no-store' };
const fail = (status: number, error: ReadBoxError) => Response.json({ error }, { status, headers: noStore });

// Reads the body with a byte cap, so a large upload is refused before it is buffered.
// The cap covers the whole multipart body, so the photo itself must be a little smaller.
async function readCapped(request: Request, limit: number): Promise<Uint8Array | 'too-large'> {
  const declared = Number(request.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > limit) return 'too-large';
  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel();
      return 'too-large';
    }
    chunks.push(value);
  }
  const body = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}

export async function readBoxForm(request: Request) {
  const body = await readCapped(request, boxReadingConfig.maxUploadBytes.value);
  if (body === 'too-large') return { kind: 'too-large' } as const;
  try {
    const form = await new Request(request.url, {
      method: 'POST',
      headers: { 'content-type': request.headers.get('content-type') ?? '' },
      body: body as Uint8Array<ArrayBuffer>,
    }).formData();
    return { kind: 'form', form } as const;
  } catch {
    return { kind: 'invalid' } as const;
  }
}

export const isJpeg = (bytes: Uint8Array) => bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;

export function createReadBoxHandler(deps: HandlerDeps) {
  return async function POST(request: Request): Promise<Response> {
    const input = await readBoxForm(request);
    if (input.kind === 'too-large') return fail(413, 'too-large');
    if (input.kind === 'invalid') return fail(400, 'no-photo');
    const photo = input.form.get('photo');
    if (!(photo instanceof Blob) || photo.size === 0) return fail(400, 'no-photo');

    const jpeg = new Uint8Array(await photo.arrayBuffer());
    if (!isJpeg(jpeg)) return fail(415, 'not-jpeg');

    const client = deps.getClient();
    if (!client) return fail(503, 'ai-not-configured');

    try {
      const reading = await readBoxPhoto(jpeg, { client, now: deps.now, log: deps.log });
      return Response.json(reading, { headers: noStore });
    } catch {
      return fail(502, 'ai-unavailable');
    }
  };
}
