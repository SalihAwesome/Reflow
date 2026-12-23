import { expect, test } from 'vitest';
import fixture from '../../supabase/seed/fake-window.json';
import { createClock } from '../lib/clock';
import { createClockHandlers } from '../lib/clock/handlers';
import type { ClockAccount } from '../lib/clock/types';
import { fastingWindow } from '../lib/engine/fasting-window';

const demoFastingWindow = fastingWindow('Doha', fixture.date);
const serverTimeMs = Date.parse(demoFastingWindow.fajr);
const demoAdmin: ClockAccount = { role: 'admin', demo: { pharmacyId: 'demo', offsetMs: 0 } };

function setup(account: ClockAccount | null) {
  let offsetMs = account?.demo?.offsetMs ?? 0;
  let resetCount = 0;
  const handlers = createClockHandlers({
    wallTime: () => serverTimeMs,
    getAccount: async (request) => account?.demo
      ? { ...account, role: request?.headers.get('X-Test-Role') === 'patient' ? 'patient' : account.role,
          demo: { ...account.demo, offsetMs } }
      : account,
    setOffset: async (value) => { offsetMs = value; },
    reset: async () => { offsetMs = 0; resetCount++; },
    realtime: () => null,
  });
  return { ...handlers, resets: () => resetCount };
}

function action(body: unknown) {
  return new Request('http://localhost/api/clock', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'http://localhost' },
    body: JSON.stringify(body),
  });
}

test('corrects a phone clock seven seconds behind the server within 100 ms', async () => {
  let elapsed = 0;
  let wallJump = 0;
  const clock = createClock({
    wallTime: () => serverTimeMs - 7_000 + elapsed + wallJump,
    monotonicTime: () => elapsed,
  });
  await clock.sync(async () => {
    elapsed = 80;
    return { serverTimeMs: serverTimeMs + 40, offsetMs: 0 };
  });
  elapsed = 250;
  wallJump = 30_000;
  expect(Math.abs(clock.now().getTime() - (serverTimeMs + elapsed))).toBeLessThanOrEqual(100);
});

test.each([
  ['iftar', Date.parse(demoFastingWindow.maghrib)],
  ['suhoor', Date.parse(demoFastingWindow.nextFajr) - 45 * 60_000],
] as const)('jumping five minutes before %s syncs to 300 seconds before its U07 slot', async (slot, slotMs) => {
  const handlers = setup(demoAdmin);
  const jump = await handlers.POST(action({ kind: 'jump', slot, minutes: 5 }));
  expect(jump.status).toBe(200);
  const clock = createClock({ wallTime: () => serverTimeMs, monotonicTime: () => 0 });
  const patientRequest = new Request('http://localhost/api/clock', { headers: { 'X-Test-Role': 'patient' } });
  await clock.sync(async () => (await handlers.GET(patientRequest)).json());
  expect(Math.abs(clock.now().getTime() - (slotMs - 300_000))).toBeLessThanOrEqual(1_000);
  expect(await (await handlers.GET()).json()).toMatchObject({ offsetMs: 0 });
  expect((await handlers.POST(action({ kind: 'reset' }))).status).toBe(200);
  expect(handlers.resets()).toBe(1);
  expect(await (await handlers.GET(patientRequest)).json()).toMatchObject({ offsetMs: 0 });
});

test('a patient can read the demo clock but cannot open the panel or change it', async () => {
  const handlers = setup({ role: 'patient', demo: { pharmacyId: 'demo', offsetMs: 42 } });
  expect(await handlers.panel()).toEqual({ kind: 'forbidden' });
  expect((await handlers.POST(action({ kind: 'reset' }))).status).toBe(403);
  expect(handlers.resets()).toBe(0);
  expect(await (await handlers.GET()).json()).toMatchObject({ offsetMs: 42 });
});

test('a non-demo account and an anonymous page get real server time with zero offset', async () => {
  for (const account of [{ role: 'patient', demo: null } satisfies ClockAccount, null]) {
    const handlers = setup(account);
    const response = await handlers.GET();
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({ serverTimeMs, offsetMs: 0, realtime: null });
  }
});

test('a clock restored without internet keeps the last correction until the server answers', async () => {
  let phone = 1_000;
  const online = createClock({ wallTime: () => phone, monotonicTime: () => phone });
  await online.sync(async () => ({ serverTimeMs: 61_000, offsetMs: 5_000 }));
  phone = 2_000;
  const correction = online.correction()!;
  expect(correction).toBe(65_000);

  // The next start has a new monotonic clock.
  let uptime = 0;
  const offline = createClock({ wallTime: () => 10_000 + uptime, monotonicTime: () => uptime });
  expect(offline.isSynced()).toBe(false);
  offline.restore(correction);
  uptime = 500;
  expect(offline.now().getTime()).toBe(75_500);
  await offline.sync(async () => ({ serverTimeMs: 100_000, offsetMs: 0 }));
  offline.restore(correction);
  expect(offline.now().getTime()).toBe(100_000);
});
