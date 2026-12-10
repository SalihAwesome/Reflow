import { expect, test, vi } from 'vitest';
import { watchPatientPlan } from '../lib/clock/realtime';

test('a live update says whether a dose or the plan changed', () => {
  const socket = Object.assign(new EventTarget(), { send: vi.fn(), close: vi.fn(), readyState: 1 });
  vi.stubGlobal('WebSocket', Object.assign(function () { return socket; }, { OPEN: 1 }));
  const updates: unknown[] = [];
  const stop = watchPatientPlan({ url: 'ws://localhost', accessToken: 'test' }, (...update) => updates.push(update), vi.fn());
  for (const data of [{ table: 'dose_logs' }, { table: 'plan_versions' }, undefined]) {
    socket.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({
      topic: 'realtime:reflow-patient-plan', event: 'postgres_changes', payload: { ids: [1], data },
    }) }));
  }
  stop();
  vi.unstubAllGlobals();
  expect(updates).toEqual([[false, 'dose_logs'], [false, 'plan_versions'], [false, undefined]]);
});
