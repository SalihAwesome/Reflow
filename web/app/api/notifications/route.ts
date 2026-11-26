import { loadPatientPlan } from '../../../lib/patient-plan/server';
import { readSupabaseAccessToken, requestSupabase } from '../../../lib/supabase/session';
import { chromePushEndpoint, notificationRequestSchema } from '../../../lib/notifications/model';
import { vapidPublicKey } from '../../../lib/notifications/server';

const headers = { 'Cache-Control': 'private, no-store' };

export async function GET() {
  const state = await loadPatientPlan();
  if (state.kind !== 'ready') {
    return new Response(null, { status: state.kind === 'unavailable' ? 503 : 401, headers });
  }
  const { active, city, fake, patientId } = state.plan;
  return Response.json({ plan: { active, city, fake, patientId }, publicKey: vapidPublicKey() }, { headers });
}

export async function POST(request: Request) {
  if (request.headers.get('origin') !== new URL(request.url).origin) {
    return new Response(null, { status: 403, headers });
  }
  const input = notificationRequestSchema.safeParse(await request.json().catch(() => null));
  if (!input.success) return new Response(null, { status: 400, headers });
  const token = await readSupabaseAccessToken();
  if (!token) return new Response(null, { status: 401, headers });
  try {
    const data = input.data;
    if (data.kind === 'subscribe') {
      const { endpoint, keys } = data.subscription;
      if (!chromePushEndpoint(endpoint)) return new Response(null, { status: 400, headers });
      const response = await requestSupabase('/rest/v1/rpc/save_reflow_push_subscription', {
        device_endpoint: endpoint, device_p256dh: keys.p256dh, device_auth: keys.auth, device_language: data.language,
      }, token);
      const status = response.ok && await response.json() === true ? 204
        : response.ok ? 409 : response.status === 401 || response.status === 403 ? 403 : 503;
      return new Response(null, { status, headers });
    }
    const occurrence = { plan_version: data.version, scheduled_dose: data.tag };
    const response = data.timing
      ? await requestSupabase('/rest/v1/rpc/record_reflow_notification_firing', {
        ...occurrence, firing_id: data.timing.id, corrected_fired_at_ms: data.timing.firedAtMs,
      }, token)
      : await requestSupabase('/rest/v1/rpc/record_reflow_notification_shown', occurrence, token);
    const status = response.ok ? 204 : response.status === 401 || response.status === 403 ? 403 : 503;
    return new Response(null, { status, headers });
  } catch {
    return new Response(null, { status: 503, headers });
  }
}
