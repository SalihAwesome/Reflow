import 'server-only';

import { z } from 'zod';
import defaults from '../../generated/shared/wearing-off.json';
import { fastingWindow, slotTimes } from '../engine';
import { requestSupabase, requestSupabaseAsService } from '../supabase/session';
import { bandReceiptId, bandTiming } from './contract';
import { scheduledDay, scheduledLineTime } from './schedule';
import { wearingOff, type WearingOffDose } from './wearing-off';

const historySchema = z.object({
  versionId: z.uuid(),
  city: z.string(),
  lines: z.array(z.object({
    id: z.uuid(), slot: z.enum(['suhoor', 'iftar', 'night']).nullable(), timing: bandTiming.nullable(),
  })),
  summaries: z.array(z.object({
    id: bandReceiptId, timeMs: z.number(), tremorShareBps: z.number(), activity: z.number(), simulated: z.boolean(),
  })),
  logs: z.record(z.string(), z.object({
    status: z.enum(['pending', 'taken', 'not-taken']), takenAtMs: z.number().nullable(),
  })),
}).nullable();

// Match the occurrence ID used by the daily-use writer and notification scheduler.
async function occurrenceId(lineId: string, timeMs: number) {
  const input = new TextEncoder().encode(lineId + '/' + new Date(timeMs).toISOString());
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', input)).slice(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x80;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

export async function refreshWearingOff(token: string, day: string) {
  const noonUtc = Date.parse(day + 'T12:00:00Z');
  const dayMs = 24 * 60 * 60 * 1000;
  const dates = Array.from({ length: defaults.historyDays + 1 }, (_, index) =>
    scheduledDay(noonUtc + (index - defaults.historyDays) * dayMs));
  const response = await requestSupabase('/rest/v1/rpc/wearing_off_history', {
    first_day: dates[1], last_day: day,
  }, token);
  if (response.status === 401) return null;
  if (!response.ok) throw new Error('Wearing-off history unavailable');
  const history = historySchema.parse(await response.json());
  if (!history?.summaries.length) return { points: [], raised: false };

  const doses: WearingOffDose[] = [];
  const occurrenceIds = new Map<string, string>();
  for (const date of dates) {
    let window;
    try { window = fastingWindow(history.city, date); } catch { continue; }
    const slots = slotTimes(window, null);
    for (const line of history.lines) {
      const plannedAtMs = scheduledLineTime(window, slots, { ...line, drugClass: 'levodopa' });
      if (plannedAtMs === null) continue;
      const id = await occurrenceId(line.id, plannedAtMs);
      const log = history.logs[id];
      if (log?.status === 'not-taken') continue;
      const takenAtMs = log?.takenAtMs ?? null;
      doses.push({ lineId: line.id, slot: line.slot, plannedAtMs, takenAtMs });
      if (takenAtMs !== null) occurrenceIds.set(line.id + ':' + takenAtMs, id);
    }
  }

  const result = wearingOff(history.summaries, doses);
  let raised = false;
  if (result.events.length) {
    const evidencePoints = new Map(result.points.map((point) => [point.summaryId, point]));
    const saved = await requestSupabaseAsService('/rest/v1/rpc/record_wearing_off_events', {
      target_version: history.versionId,
      matches: result.events.map(({ summaryId, lineId }) => {
        const point = evidencePoints.get(summaryId);
        const occurrence = occurrenceIds.get(lineId + ':' + point?.doseAtMs);
        return { summary_id: summaryId, line_id: lineId, dose_id: occurrence, taken_at_ms: point?.doseAtMs };
      }),
    });
    if (!saved.ok) throw new Error('Wearing-off event unavailable');
    raised = z.boolean().parse(await saved.json());
  }
  return { points: result.points, raised };
}
