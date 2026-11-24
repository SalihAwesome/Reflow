import { createHash } from 'node:crypto';
import { parseUtcTime, topics } from '../contracts';
import { dohaTimetable, fastingWindow, fixedTimeInWindow, timetableTimeZone } from '../engine/fasting-window';
import { slotTimes } from '../engine/plan-check';
import type { TagSnapshot } from './model';

const minute = 60_000;

function occurrenceId(lineId: string, scheduledAt: string) {
  // Same UUIDv8 derivation as the daily log and notifications.
  const bytes = createHash('sha256').update(`${lineId}/${scheduledAt}`).digest().subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x80;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

export function tagWindows(snapshot: TagSnapshot, at: number) {
  if (snapshot.city !== dohaTimetable.city) return [];
  const date = new Intl.DateTimeFormat('sv-SE', {
    timeZone: timetableTimeZone(snapshot.city), year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(at);
  const index = dohaTimetable.days.findIndex((day) => day.date === date);
  if (index < 0) return [];

  return dohaTimetable.days.slice(Math.max(0, index - 1), Math.min(index + 2, dohaTimetable.days.length - 1))
    .flatMap((day) => {
      const window = fastingWindow(snapshot.city, day.date);
      const slots = slotTimes(window, null);
      return snapshot.lines.flatMap((line) => {
        const { slot, timing } = line;
        const anchor = slot ? slots[slot] : timing?.kind === 'fixed-clock'
          ? fixedTimeInWindow(window, timing.localTime, timing.timeZone) : null;
        if (!anchor) return [];
        const start = Date.parse(anchor) - (timing?.kind === 'before-meal' ? timing.minutes * minute : 0);
        const end = slot === 'suhoor' ? Date.parse(window.nextFajr) : start + topics.slots.ordinaryDueMinutes.value * minute;
        if (end <= start) return [];
        const scheduledAt = parseUtcTime(new Date(start).toISOString());
        return [{
          lineId: line.id, doseId: occurrenceId(line.id, scheduledAt), slot, scheduledAt,
          dueFrom: scheduledAt, dueUntil: parseUtcTime(new Date(end).toISOString()),
        }];
      });
    }).sort((a, b) => Date.parse(a.scheduledAt) - Date.parse(b.scheduledAt));
}
