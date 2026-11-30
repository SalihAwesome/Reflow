// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { PendingAlerts } from '../components/monitoring/actions';
import { PatientNotificationRuntime } from '../components/patient-plan/notifications';
import { SessionStarted } from '../components/shell/session-started';

const route = vi.hoisted(() => ({ pathname: '/profile' }));
vi.mock('next/navigation', () => ({ usePathname: () => route.pathname }));
const fetchMock = vi.fn<(url: string) => Promise<Response>>();

beforeEach(() => {
  route.pathname = '/profile';
  vi.useFakeTimers();
  fetchMock.mockReset().mockImplementation(async () => new Response(null, { status: 401 }));
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('Notification', { permission: 'default' });
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { getRegistration: async () => undefined } });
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
  fetchMock.mockImplementation(async (url) => url === '/api/notifications' ? new Response(null, { status: 401 }) : Response.json({
    viewer: { id: 'd0000000-0000-4000-8000-000000000003', role: 'caregiver', alerts: [] }, publicKey: null,
  }));
  render(<PatientNotificationRuntime lang="en" />);
  await advance(20_000);
  expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(['/api/notifications', '/api/monitor', '/api/monitor']);
});
