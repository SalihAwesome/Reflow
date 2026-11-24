import { deliverCronNotifications, isNotificationCronAuthorized } from '../../../../lib/notifications/server';
import { dispatchMonitoring, recordClosedMonitorWindows } from '../../../../lib/monitoring/server';

export const maxDuration = 60;

export async function POST(request: Request) {
  if (!isNotificationCronAuthorized(request.headers.get('x-reflow-cron-secret'))) {
    return new Response(null, { status: 401 });
  }
  const [reminders, windows, push] = await Promise.allSettled([
    deliverCronNotifications(), recordClosedMonitorWindows(), dispatchMonitoring(),
  ]);
  const doses = reminders.status === 'fulfilled' ? reminders.value : { sent: 0, failed: 1 };
  const alerts = windows.status === 'fulfilled' ? windows.value : { recorded: 0, failures: 1 };
  const delivery = push.status === 'fulfilled' ? push.value : { sent: 0, failed: 1 };
  return Response.json({ ...doses, alerts, delivery }, { status: doses.failed || alerts.failures || delivery.failed ? 503 : 200 });
}
