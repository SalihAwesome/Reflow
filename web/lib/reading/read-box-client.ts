import {
  readBoxErrorSchema, readBoxResponseSchema, type ReadBoxError, type ReadBoxResponse,
} from './box-reading-response';
import { shrinkPhoto } from './shrink-photo';

export type UploadResult =
  | { kind: 'reading'; reading: ReadBoxResponse }
  | { kind: 'error'; error: ReadBoxError | 'network' | 'bad-response' };

type Send = (url: string, init: RequestInit) => Promise<Response>;
type Deps = { send?: Send; shrink?: (photo: Blob) => Promise<Blob> };

// Shrinks the photo in the browser by D12, then asks the server to read it.
export async function uploadBoxPhoto(photo: Blob, deps: Deps = {}): Promise<UploadResult> {
  const send = deps.send ?? ((url, init) => fetch(url, init));
  const shrunk = await (deps.shrink ?? shrinkPhoto)(photo);
  const body = new FormData();
  body.append('photo', shrunk, 'box.jpg');

  let response: Response;
  try {
    response = await send('/api/read-box', { method: 'POST', body });
  } catch {
    return { kind: 'error', error: 'network' };
  }

  let json: unknown;
  try {
    json = await response.json();
  } catch {
    return { kind: 'error', error: 'bad-response' };
  }

  if (response.ok) {
    const reading = readBoxResponseSchema.safeParse(json);
    return reading.success ? { kind: 'reading', reading: reading.data } : { kind: 'error', error: 'bad-response' };
  }
  const failure = readBoxErrorSchema.safeParse(json);
  return failure.success ? { kind: 'error', error: failure.data.error } : { kind: 'error', error: 'bad-response' };
}
