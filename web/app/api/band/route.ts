import { z } from 'zod';
import { ackBody, bandReceiptId, packetBody, stateSchema } from '../../../lib/band/contract';
import { readRecording, recordingFileLimit } from '../../../lib/band/source';
import { decodeTelemetry, packetBytes } from '../../../lib/band/telemetry';
import { refreshWearingOff } from '../../../lib/band/wearing-off-server';
import { readSupabaseAccessToken, requestSupabase, supabaseConfiguration } from '../../../lib/supabase/session';

const saveBody = z.object({ operation: z.literal('recording'), id: z.uuid(), recording: z.unknown() });
const wearingOffBody = z.strictObject({ operation: z.literal('wearing-off'), day: z.iso.date() });
const unavailable = () => Response.json({ message: 'Band service unavailable' }, { status: 503 });
const invalid = () => Response.json({ message: 'Invalid band request' }, { status: 400 });
const forbidden = () => Response.json({ message: 'Band request forbidden' }, { status: 403 });
// The app and the website keep what they were sending after 401. After 403 they drop it.
const signedOut = () => Response.json({ message: 'Sign in again' }, { status: 401 });
const privateHeaders = { 'Cache-Control': 'private, no-store' };

export async function GET(request: Request) {
  const day = z.iso.date().safeParse(new URL(request.url).searchParams.get('day'));
  if (!day.success) return invalid();
  try {
    const token = await readSupabaseAccessToken();
    if (!token) return signedOut();
    const result = await requestSupabase('/rest/v1/rpc/band_screen_state', { for_day: day.data }, token);
    if (!result.ok) return result.status === 401 ? signedOut() : unavailable();
    return Response.json(stateSchema.parse(await result.json()), { headers: privateHeaders });
  } catch {
    return unavailable();
  }
}

export async function POST(request: Request) {
  const site = request.headers.get('sec-fetch-site');
  if ((site && site !== 'same-origin' && site !== 'none') ||
    !request.headers.get('content-type')?.startsWith('application/json')) return forbidden();
  try {
    const token = await readSupabaseAccessToken();
    if (!token) return signedOut();
    const length = Number(request.headers.get('content-length'));
    if (length > recordingFileLimit + 4_096) return invalid();
    const text = await request.text();
    if (new TextEncoder().encode(text).byteLength > recordingFileLimit + 4_096) return invalid();
    let input: unknown;
    try { input = JSON.parse(text); } catch { return invalid(); }

    const curve = wearingOffBody.safeParse(input);
    if (curve.success) {
      const points = await refreshWearingOff(token, curve.data.day);
      return points ? Response.json(points, { headers: privateHeaders }) : signedOut();
    }

    const relay = packetBody.safeParse(input);
    if (relay.success) {
      const { versionId, source, hex } = relay.data;
      const bytes = packetBytes(hex);
      const telemetry = bytes && decodeTelemetry('', source, bytes);
      if (!telemetry) return invalid();
      if (telemetry.kind === 'event' && telemetry.type === 'wearingOff') return invalid();
      const result = await requestSupabase('/rest/v1/rpc/relay_band_packet', {
        target_version: versionId, source_key: source, packet: { ...telemetry, wire: hex },
      }, token);
      if (!result.ok) return rpcError(result);
      return Response.json({ id: bandReceiptId.parse(await result.json()) });
    }

    const ack = ackBody.safeParse(input);
    if (ack.success) {
      const result = await requestSupabase('/rest/v1/rpc/acknowledge_band_event', { event_id: ack.data.id }, token);
      return result.ok ? new Response(null, { status: 204 }) : rpcError(result);
    }

    const save = saveBody.safeParse(input);
    if (!save.success) return invalid();
    let recording;
    try { recording = readRecording(save.data.recording); } catch { return invalid(); }
    const { endpoint, publicKey } = supabaseConfiguration();
    const account = await fetch(new URL('/auth/v1/user', endpoint), {
      headers: { apikey: publicKey, Authorization: 'Bearer ' + token },
      cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(8_000),
    });
    if (!account.ok) return account.status === 401 || account.status === 403 ? signedOut() : unavailable();
    const { id } = z.object({ id: z.uuid() }).parse(await account.json());
    const path = 'data/recordings/' + id + '/' + save.data.id + '.json';
    const result = await fetch(new URL('/storage/v1/object/band-recordings/' + path, endpoint), {
      method: 'POST',
      headers: { apikey: publicKey, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(recording),
      cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(12_000),
    });
    if (!result.ok) {
      const error = await result.json().catch(() => null);
      if (result.status === 409 || error?.error === 'Duplicate') return Response.json({ path });
      if (result.status === 401) return signedOut();
      return result.status === 403 || error?.statusCode === '403' ? forbidden() : unavailable();
    }
    return Response.json({ path });
  } catch {
    return unavailable();
  }
}

async function rpcError(result: Response) {
  const error = await result.json().catch(() => null);
  if (error?.code === '55000') return Response.json({ message: 'The active plan changed' }, { status: 409 });
  if (error?.code === '22023') return invalid();
  if (result.status === 401) return signedOut();
  return result.status === 403 ? forbidden() : unavailable();
}
