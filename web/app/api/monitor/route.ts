import { pushServiceEndpoint } from '../../../lib/notifications/model';
import { vapidPublicKey } from '../../../lib/notifications/server';
import { monitorCommandSchema } from '../../../lib/monitoring/model';
import { loadMonitorViewer } from '../../../lib/monitoring/server';
import { readSupabaseAccessToken, requestSupabase } from '../../../lib/supabase/session';
import { z } from 'zod';

const headers = { 'Cache-Control': 'private, no-store' };

export async function GET() {
  const state = await loadMonitorViewer();
  // Every page asks, so a visitor who is not signed in is an expected answer and not an error.
  if (state.kind !== 'ready') return new Response(null, { status: state.kind === 'sign-in' ? 204 : 503, headers });
  return Response.json({ viewer: state.viewer, publicKey: vapidPublicKey() }, { headers });
}

export async function POST(request: Request) {
  const origin = request.headers.get('origin');
  const site = request.headers.get('sec-fetch-site');
  if (!origin || (site ? site !== 'same-origin' : origin !== new URL(request.url).origin)) {
    return new Response(null, { status: 403, headers });
  }
  const input = monitorCommandSchema.safeParse(await request.json().catch(() => null));
  if (!input.success) return new Response(null, { status: 400, headers });
  const token = await readSupabaseAccessToken();
  if (!token) return new Response(null, { status: 401, headers });
  try {
    const data = input.data;
    const rpc = '/rest/v1/rpc/';
    let response: Response;
    switch (data.kind) {
      case 'subscribe': {
        const { endpoint, keys } = data.subscription;
        if (!pushServiceEndpoint(endpoint)) return new Response(null, { status: 400, headers });
        response = await requestSupabase(rpc + 'subscribe_monitor_account', {
          device_endpoint: endpoint, device_p256dh: keys.p256dh, device_auth: keys.auth, device_language: data.language,
        }, token);
        break;
      }
      case 'ack':
        response = await requestSupabase(rpc + 'ack_monitor_alert', { target_alert: data.id }, token);
        break;
      case 'close':
        response = await requestSupabase(rpc + 'close_monitor_alert', { target_alert: data.id, note: data.note }, token);
        break;
      case 'revision':
        response = await requestSupabase(rpc + 'open_monitor_revision', { target_patient: data.patient }, token);
        if (response.ok) {
          const result = z.uuid().safeParse(await response.json());
          return result.success ? Response.json({ caseId: result.data }, { headers }) : new Response(null, { status: 409, headers });
        }
        break;
    }
    const status = response.ok ? await response.json() === true ? 204 : 409
      : response.status === 401 ? 401 : response.status === 403 ? 403 : 503;
    return new Response(null, { status, headers });
  } catch {
    return new Response(null, { status: 503, headers });
  }
}
