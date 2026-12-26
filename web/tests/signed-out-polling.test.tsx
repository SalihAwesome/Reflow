// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { PendingAlerts } from '../components/monitoring/actions';
import { PatientNotificationRuntime } from '../components/patient-plan/notifications';
import { PlanUpdates } from '../components/patient-plan/runtime';
import { SessionStarted } from '../components/shell/session-started';
import { appClock } from '../lib/clock';
import type { NotificationPlan } from '../lib/notifications/model';

const route = vi.hoisted(() => ({ pathname: '/profile', refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ usePathname: () => route.pathname, useRouter: () => route }));
const { dueDoses } = vi.hoisted(() => ({ dueDoses: vi.fn() }));
vi.mock('../lib/notifications/schedule', () => ({ localDoseNotification: dueDoses }));
const fetchMock = vi.fn<(url: string) => Promise<Response>>();

beforeEach(() => {
  route.pathname = '/profile';
  vi.useFakeTimers();
  fetchMock.mockReset().mockImplementation(async () => new Response(null, { status: 204 }));
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('Notification', { permission: 'default' });
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { addEventListener: () => undefined, getRegistration: async () => undefined } });
});

afterEach(() => {
  cleanup();
  Reflect.deleteProperty(navigator, 'serviceWorker');
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function advance(time = 0) {
  await act(async () => { await vi.advanceTimersByTimeAsync(time); });
}

test.each([
  { Component: PendingAlerts, endpoints: ['/api/monitor'] },
  { Component: PatientNotificationRuntime, endpoints: ['/api/notifications', '/api/monitor'] },
])('$endpoints polling stops after sign-out and checks again on route change or sign-in', async ({ Component, endpoints }) => {
  const { rerender } = render(<><Component lang="en" /></>);
  await advance();
  expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(endpoints);
  expect(vi.getTimerCount()).toBe(0);
  window.dispatchEvent(new Event('focus'));
  window.dispatchEvent(new Event('online'));
  document.dispatchEvent(new Event('visibilitychange'));
  window.dispatchEvent(new Event('reflow-monitor-change'));
  await advance(60_000);
  expect(fetchMock).toHaveBeenCalledTimes(endpoints.length);

  route.pathname = '/plan';
  rerender(<><Component lang="en" /></>);
  await advance(60_000);
  expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([...endpoints, ...endpoints]);

  rerender(<><Component lang="en" /><SessionStarted /></>);
  await advance(60_000);
  expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([...endpoints, ...endpoints, ...endpoints]);
});

test('keeps the monitoring fallback for a signed-in caregiver without a patient notification plan', async () => {
  fetchMock.mockImplementation(async (url) => url === '/api/notifications' ? new Response(null, { status: 204 }) : Response.json({
    viewer: { id: 'd0000000-0000-4000-8000-000000000003', role: 'caregiver', alerts: [] }, publicKey: null,
  }));
  render(<PatientNotificationRuntime lang="en" />);
  await advance(20_000);
  expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(['/api/notifications', '/api/monitor', '/api/monitor']);
});

test.each([['patient', 0], ['caregiver', 1]] as const)('an alert the patient acknowledged leaves the banner of a %s with %i link', async (role, links) => {
  fetchMock.mockImplementation(async () => Response.json({ viewer: { id: 'd0000000-0000-4000-8000-000000000003', role, alerts: [{
    id: 'd0000000-0000-4000-8000-000000000009', type: 'fall', occurredAt: '2026-12-20T10:00:00Z', slot: null, level: 'red', status: 'open',
    simulated: false, patientName: role === 'caregiver' ? 'Abu Khalid' : null, acknowledged: true,
  }] }, publicKey: null }));
  render(<PendingAlerts lang="en" />);
  await advance();
  expect(screen.queryAllByRole('link')).toHaveLength(links);
});

test('uses the page plan on mount and reads again on wake-up or a stalled realtime refresh', async () => {
  const events = new EventTarget();
  vi.stubGlobal('EventSource', class {
    addEventListener = events.addEventListener.bind(events);
    close() {}
  });
  const plan = { patientId: 'd0000000-0000-4000-8000-000000000004', active: null, city: 'Doha', fake: true };
  fetchMock.mockImplementation(async () => Response.json({ plan, publicKey: null }));
  const page = () => <PatientNotificationRuntime lang="en"><PlanUpdates plan={{ ...plan }} /></PatientNotificationRuntime>;
  const { rerender } = render(page());
  await advance();
  expect(fetchMock).not.toHaveBeenCalled();
  events.dispatchEvent(new MessageEvent('message', { data: 'ready' }));
  expect(route.refresh).toHaveBeenCalled();
  rerender(page());
  await advance(1_000);
  expect(fetchMock).not.toHaveBeenCalled();
  events.dispatchEvent(new MessageEvent('message', { data: 'ready' }));
  await advance(1_000);
  events.dispatchEvent(new MessageEvent('message', { data: 'plan' }));
  await advance();
  window.dispatchEvent(new Event('online'));
  await advance();
  expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(Array(3).fill('/api/notifications'));
});

test('a page that stays open past midnight in Doha reads the new day once', async () => {
  vi.stubGlobal('EventSource', class { addEventListener() {} close() {} });
  vi.spyOn(appClock, 'isSynced').mockReturnValue(true);
  vi.setSystemTime('2026-12-20T20:59:30Z');
  route.refresh.mockClear();
  render(<PlanUpdates plan={{ patientId: 'd0000000-0000-4000-8000-000000000004', active: null, city: 'Doha', fake: false }} />);
  await advance(20_000);
  expect(route.refresh).not.toHaveBeenCalled();
  await advance(120_000);
  expect(route.refresh).toHaveBeenCalledOnce();
});

const patientId = 'd0000000-0000-4000-8000-000000000004';
function stubEvents() {
  const events = new EventTarget();
  vi.stubGlobal('EventSource', class {
    addEventListener = events.addEventListener.bind(events);
    close() {}
  });
  return events;
}

test.each([
  { name: 'a reconnect', send: [new Event('error'), new MessageEvent('message', { data: 'ready' })] },
  { name: 'a dose saved in another tab', send: [new MessageEvent('message', { data: 'dose' })] },
  { name: 'an approval of another version', send: [new MessageEvent('message', { data: 'approved' })] },
])('$name leaves no gap in the check for due doses', async ({ send }) => {
  const events = stubEvents();
  vi.stubGlobal('Notification', { permission: 'granted' });
  vi.spyOn(appClock, 'isSynced').mockReturnValue(true);
  dueDoses.mockReset().mockResolvedValue([]);
  const active = { id: patientId, version: 1, pharmacist: 'Demo', lines: [] };
  const plan = { patientId, city: 'Doha', fake: false, active } as unknown as NotificationPlan;
  fetchMock.mockImplementation(async () => {
    await new Promise((resolve) => setTimeout(resolve, 3_000));
    return Response.json({ plan, publicKey: null });
  });
  render(<PatientNotificationRuntime lang="en"><PlanUpdates plan={plan} /></PatientNotificationRuntime>);
  await advance(1_000);
  for (const event of send) {
    events.dispatchEvent(event);
    await advance(400);
  }
  await advance(4_000);
  const checks = dueDoses.mock.calls.map(([, , before, now]) => [before, now]);
  expect(checks.length).toBeGreaterThan(5);
  for (const [index, [before, now]] of checks.entries()) {
    if (index) expect(before).toBe(checks[index - 1][1]);
    // A longer gap counts as a resumed tab, which drops the reminder.
    expect(now - before).toBeLessThan(2_000);
  }
  expect(checks.at(-1)![1] - checks[0][0]).toBeGreaterThan(4_000);
});

test('a replaced plan sends no reminder while the new one loads', async () => {
  const events = stubEvents();
  vi.stubGlobal('Notification', { permission: 'granted' });
  vi.spyOn(appClock, 'isSynced').mockReturnValue(true);
  dueDoses.mockReset().mockResolvedValue([]);
  const active = { id: patientId, version: 1, pharmacist: 'Demo', lines: [] };
  const plan = { patientId, city: 'Doha', fake: false, active } as unknown as NotificationPlan;
  fetchMock.mockImplementation(() => new Promise(() => {}));
  render(<PatientNotificationRuntime lang="en"><PlanUpdates plan={plan} /></PatientNotificationRuntime>);
  await advance(1_000);
  expect(dueDoses).toHaveBeenCalled();
  dueDoses.mockClear();
  events.dispatchEvent(new MessageEvent('message', { data: 'plan' }));
  await advance(2_000);
  expect(dueDoses).not.toHaveBeenCalled();
});

test.each([
  { name: 'an approval keeps a reminder that was on its way', data: 'approved', next: patientId, dueFirst: true, shown: 1 },
  { name: 'an approval keeps a dose that falls due during the refresh', data: 'approved', next: patientId, dueFirst: false, shown: 1 },
  { name: 'a replaced plan loses a reminder that was on its way', data: 'plan', next: 'd0000000-0000-4000-8000-000000000006', dueFirst: true, shown: 0 },
])('$name', async ({ data, next, dueFirst, shown }) => {
  const events = stubEvents();
  vi.stubGlobal('Notification', { permission: 'granted' });
  vi.spyOn(appClock, 'isSynced').mockReturnValue(true);
  const posted: string[] = [];
  const worker = { postMessage: ({ kind }: { kind: string }, [port]: MessagePort[]) => {
    posted.push(kind);
    port.postMessage(true);
  } };
  let slow = false;
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { addEventListener: () => undefined, getRegistration: async () => {
    if (slow) await new Promise((resolve) => setTimeout(resolve, 200));
    return { active: worker };
  } } });
  const plan = (id: string) => ({ patientId, city: 'Doha', fake: false, active: { id, version: 1, pharmacist: 'Demo', lines: [] } }) as unknown as NotificationPlan;
  fetchMock.mockImplementation(async (url) => Response.json(url === '/api/monitor'
    ? { viewer: { id: patientId, role: 'patient', alerts: [] }, publicKey: null } : { plan: plan(next), publicKey: null }));
  let due = Infinity;
  dueDoses.mockReset().mockImplementation(async ({ id }, _city, before, now) => id === patientId && before < due && due <= now
    ? [{ tag: 'dose', lineIds: [], dueAt: new Date(due), medicines: [], doses: [] }] : []);
  render(<PatientNotificationRuntime lang="en"><PlanUpdates plan={plan(patientId)} /></PatientNotificationRuntime>);
  await advance(1_000);
  expect(dueDoses).toHaveBeenCalled();
  slow = true;
  const checks = dueDoses.mock.calls.length;
  while (dueDoses.mock.calls.length === checks) {
    if (dueFirst) due = dueDoses.mock.calls.at(-1)![3] + 100;
    await advance(10);
  }
  if (!dueFirst) due = dueDoses.mock.calls.at(-1)![3] + 50;
  events.dispatchEvent(new MessageEvent('message', { data }));
  await advance(1_500);
  expect(posted.filter((kind) => kind === 'show-dose')).toHaveLength(shown);
});

test('a plan event between two reminders never sends the first one again', async () => {
  const events = stubEvents();
  vi.stubGlobal('Notification', { permission: 'granted' });
  vi.spyOn(appClock, 'isSynced').mockReturnValue(true);
  const posted: string[] = [];
  const worker = { postMessage: ({ kind, payload }: { kind: string; payload?: { tag: string } }, [port]: MessagePort[]) => {
    if (kind === 'show-dose' && payload) {
      posted.push(payload.tag);
      if (posted.length === 1) events.dispatchEvent(new MessageEvent('message', { data: 'plan' }));
    }
    port.postMessage(true);
  } };
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { addEventListener: () => undefined, getRegistration: async () => ({ active: worker }) } });
  const plan = { patientId, city: 'Doha', fake: false, active: { id: patientId, version: 1, pharmacist: 'Demo', lines: [] } } as unknown as NotificationPlan;
  fetchMock.mockImplementation(async (url) => Response.json(url === '/api/monitor'
    ? { viewer: { id: patientId, role: 'patient', alerts: [] }, publicKey: null } : { plan, publicKey: null }));
  let due: number | undefined;
  dueDoses.mockReset().mockImplementation(async (_plan, _city, before, now) => {
    due ??= now;
    return before < due! && due! <= now ? ['first', 'second'].map((tag) => ({ tag, lineIds: [], dueAt: new Date(due!), medicines: [], doses: [] })) : [];
  });
  render(<PatientNotificationRuntime lang="en"><PlanUpdates plan={plan} /></PatientNotificationRuntime>);
  await advance(3_000);
  expect(posted.filter((tag) => tag === 'first')).toHaveLength(1);
});

test('a page rendered for another account does not take over this device’s notifications', async () => {
  stubEvents();
  const signedIn = 'd0000000-0000-4000-8000-000000000005';
  const bound: unknown[] = [];
  const active = { postMessage: (message: { kind: string; patientId: string }, [port]: MessagePort[]) => {
    if (message.kind === 'bind-notifications') bound.push(message.patientId);
    port.postMessage(true);
  } };
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { addEventListener: () => undefined, getRegistration: async () => ({ active }) } });
  fetchMock.mockImplementation(async (url) => Response.json(url === '/api/monitor'
    ? { viewer: { id: signedIn, role: 'patient', alerts: [] }, publicKey: null }
    : { plan: { patientId: signedIn, city: 'Doha', fake: false, active: null }, publicKey: null }));
  render(<PatientNotificationRuntime lang="en">
    <PlanUpdates plan={{ patientId, city: 'Doha', fake: false, active: null }} />
  </PatientNotificationRuntime>);
  await advance(100);
  expect(bound).toEqual([signedIn]);
});

test('reminders continue after the connection is lost', async () => {
  const events = stubEvents();
  vi.stubGlobal('Notification', { permission: 'granted' });
  vi.spyOn(appClock, 'isSynced').mockReturnValue(true);
  dueDoses.mockReset().mockResolvedValue([]);
  const active = { id: patientId, version: 1, pharmacist: 'Demo', lines: [] };
  const plan = { patientId, city: 'Doha', fake: false, active } as unknown as NotificationPlan;
  fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
  render(<PatientNotificationRuntime lang="en"><PlanUpdates plan={plan} /></PatientNotificationRuntime>);
  events.dispatchEvent(new Event('error'));
  await advance(60_000);
  dueDoses.mockClear();
  await advance(2_000);
  expect(dueDoses).toHaveBeenCalled();
});
