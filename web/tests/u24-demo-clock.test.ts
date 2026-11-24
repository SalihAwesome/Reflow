import { expect, test, vi } from 'vitest';
import { recordClosedMonitorWindows } from '../lib/monitoring/server';
import { demoDay } from '../lib/clock/handlers';
import { fastingWindow } from '../lib/engine/fasting-window';
import { topics } from '../lib/contracts';

const { rpc, current } = vi.hoisted(() => ({
  rpc: vi.fn(),
  current: { at: 0 },
}));
vi.mock('server-only', () => ({}));
vi.mock('../lib/clock', () => ({ wallTime: () => 0 }));
vi.mock('../lib/supabase/session', () => ({
  readSupabaseAccessToken: vi.fn(),
  requestSupabase: vi.fn(),
}));
vi.mock('../lib/notifications/server', () => ({ serviceRpc: rpc, configuredVapid: vi.fn() }));

test('two forward jumps preserve the accepted demo instant when finding closed doses', async () => {
  const maghrib = Date.parse(fastingWindow('Doha', demoDay.date).maghrib);
  const id = '24000000-0000-4000-8000-000000000001';
  rpc.mockImplementation(async (method: string, input: { after_patient?: string | null }) => {
    if (method === 'monitor_closed_dose') return Response.json(true);
    if (input.after_patient) return Response.json([]);
    return Response.json([{
      patientId: id, city: 'Doha', offsetMs: current.at,
      acceptedAt: new Date(maghrib - 30 * 60_000).toISOString(),
      endedAt: null, clockReason: null,
      plan: { id, version: 1, pharmacist: 'Fixture', lines: [{
        id, medicineId: id, name: 'Fixture', photo: false, kind: 'scheduled',
        quantity: 1, unit: 'tablet', slot: 'iftar', timing: null,
      }] },
    }]);
  });
  current.at = maghrib - 5 * 60_000;
  expect(await recordClosedMonitorWindows()).toEqual({ recorded: 0, failures: 0 });
  current.at = maghrib + topics.slots.ordinaryDueMinutes.value * 60_000;
  expect(await recordClosedMonitorWindows()).toEqual({ recorded: 1, failures: 0 });
  expect(rpc.mock.calls.filter(([method]) => method === 'monitor_closed_dose')).toHaveLength(1);
});
