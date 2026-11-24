import { createHash } from 'node:crypto';
import { expect, test, vi } from 'vitest';
import { POST } from '../app/api/band/route';
import { fastingWindow, slotTimes } from '../lib/engine';
import { dohaTimetable } from '../lib/engine/fasting-window';
import { encodeEvent } from '../lib/band/protocol';
import { packetHex } from '../lib/band/telemetry';
import { requestSupabase, requestSupabaseAsService } from '../lib/supabase/session';

vi.mock('server-only', () => ({}));
vi.mock('../lib/supabase/session', () => ({
  readSupabaseAccessToken: vi.fn().mockResolvedValue('test-session'),
  requestSupabase: vi.fn(),
  requestSupabaseAsService: vi.fn(),
  supabaseConfiguration: vi.fn(),
}));

const lineId = '00000000-0000-4000-8000-000000000001';
const versionId = '00000000-0000-4000-8000-000000000002';
const minute = 60_000;

function bandRequest(body: object) {
  return new Request('http://localhost/api/band', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
}

test('reads the patient-tap occurrence log and sends the repeat to the service under its stable dose ID', async () => {
  const days = dohaTimetable.days.slice(1, 3);
  const logs: Record<string, { status: 'taken'; takenAtMs: number }> = {};
  const summaries = days.flatMap(({ date }, dayIndex) => {
    const planned = slotTimes(fastingWindow('Doha', date), null).suhoor;
    const hex = createHash('sha256').update(lineId + '/' + new Date(planned).toISOString()).digest('hex');
    const occurrence = [hex.slice(0, 8), hex.slice(8, 12), '8' + hex.slice(13, 16),
      ((parseInt(hex[16], 16) & 3) | 8).toString(16) + hex.slice(17, 20), hex.slice(20, 32)].join('-');
    const takenAtMs = Date.parse(planned) + (dayIndex + 1) * 20 * minute;
    logs[occurrence] = { status: 'taken', takenAtMs };
    return [250, 250, 250, 900, 950].map((tremorShareBps, index) => ({
      id: '00000000-0000-f000-1000-0000000000' + (10 * (dayIndex + 1) + index),
      timeMs: takenAtMs + (index < 3 ? index + 1 : 176 + index) * minute,
      tremorShareBps, simulated: false, activity: 2,
    }));
  });
  vi.mocked(requestSupabase).mockResolvedValueOnce(Response.json({
    versionId, city: 'Doha', lines: [{ id: lineId, slot: 'suhoor', timing: null }], logs, summaries,
  }));
  vi.mocked(requestSupabaseAsService).mockResolvedValueOnce(Response.json(true));

  const result = await POST(bandRequest({ operation: 'wearing-off', day: dohaTimetable.days[3].date }));
  expect(result.status).toBe(200);
  const curve = await result.json();
  expect(curve.raised).toBe(true);
  expect(curve.points.at(-1)).toMatchObject({ hours: 3, timing: 'taken' });
  expect(requestSupabaseAsService).toHaveBeenCalledExactlyOnceWith('/rest/v1/rpc/record_wearing_off_events', {
    target_version: versionId,
    matches: [{ summary_id: summaries.at(-1)?.id, line_id: lineId,
      dose_id: Object.keys(logs)[1], taken_at_ms: Object.values(logs)[1].takenAtMs }],
  });
});

test('a standalone wearing-off wire event cannot take the relay path', async () => {
  vi.mocked(requestSupabase).mockClear();
  const hex = packetHex(encodeEvent({
    type: 'wearingOff', timeMs: Date.UTC(2027, 1, 10), simulated: true,
    confidenceBps: 9500, tremorShareBps: 950, heartRateBpm: null,
    skinConductanceResponses: 0, activity: 2,
  }));
  const result = await POST(bandRequest({ operation: 'relay', versionId, source: 'sim:wearingOff', hex }));
  expect(result.status).toBe(400);
  expect(requestSupabase).not.toHaveBeenCalled();
});
