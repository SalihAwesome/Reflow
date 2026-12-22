import { expect, test, vi } from 'vitest';

const states = vi.hoisted(() => ({ monitor: 'sign-in', plan: 'sign-in' }));
vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock('../lib/monitoring/server', () => ({ loadMonitorViewer: async () => ({ kind: states.monitor }) }));
vi.mock('../lib/patient-plan/server', () => ({ loadPatientPlan: async () => ({ kind: states.plan }) }));

test('a signed-out visitor gets an empty answer, an outage stays an error, and a signed-out change is refused', async () => {
  const monitor = await import('../app/api/monitor/route');
  const notifications = await import('../app/api/notifications/route');
  expect([(await monitor.GET()).status, (await notifications.GET()).status]).toEqual([204, 204]);
  Object.assign(states, { monitor: 'unavailable', plan: 'unavailable' });
  expect([(await monitor.GET()).status, (await notifications.GET()).status]).toEqual([503, 503]);
  const change = await monitor.POST(new Request('https://reflow.example/api/monitor', {
    method: 'POST', headers: { origin: 'https://reflow.example' },
    body: JSON.stringify({ kind: 'ack', id: 'd0000000-0000-4000-8000-000000000003' }),
  }));
  expect(change.status).toBe(401);
});
