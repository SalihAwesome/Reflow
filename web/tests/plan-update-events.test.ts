import { expect, test, vi } from 'vitest';
import { watchPatientPlan } from '../lib/clock/realtime';

test('a live update says which row changed and the status of a plan version', () => {
  const socket = Object.assign(new EventTarget(), { send: vi.fn(), close: vi.fn(), readyState: 1 });
  vi.stubGlobal('WebSocket', Object.assign(function () { return socket; }, { OPEN: 1 }));
  const updates: unknown[] = [];
  const stop = watchPatientPlan({ url: 'ws://localhost', accessToken: 'test' }, (...update) => updates.push(update), vi.fn());
  for (const data of [{ table: 'dose_logs', record: { status: 'taken' } }, { table: 'plan_versions', record: { id: '1', status: 'approved' } },
    { table: 'plan_versions', record: null }, undefined]) {
    socket.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({
      topic: 'realtime:reflow-patient-plan', event: 'postgres_changes', payload: { ids: [1], data },
    }) }));
  }
  stop();
  vi.unstubAllGlobals();
  expect(updates).toEqual([[false, { table: 'dose_logs', record: { status: 'taken' } }], [false, { table: 'plan_versions', record: { status: 'approved' } }],
    [false, { table: 'plan_versions', record: undefined }], [false, undefined]]);
});
