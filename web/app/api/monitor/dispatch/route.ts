import { dispatchMonitoring } from '../../../../lib/monitoring/server';
import { isNotificationCronAuthorized } from '../../../../lib/notifications/server';

export const maxDuration = 60;

export async function POST(request: Request) {
  if (!isNotificationCronAuthorized(request.headers.get('x-reflow-cron-secret'))) {
    return new Response(null, { status: 401 });
  }
  try {
    const result = await dispatchMonitoring();
    return Response.json(result, { status: result.failed ? 503 : 200 });
  } catch {
    return new Response(null, { status: 503 });
  }
}
