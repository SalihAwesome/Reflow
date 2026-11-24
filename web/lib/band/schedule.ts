import { fastingWindow, slotTimes } from '../engine';
import { fixedTimeInWindow, timetableTimeZone } from '../engine/fasting-window';
import type { SlotId } from '../contracts';

export type ScheduledLine = {
  drugClass: string | null;
  slot: SlotId | null;
  timing: { kind: 'fixed-clock'; localTime: string; timeZone: string } |
    { kind: 'before-meal'; minutes: number } | null;
};

const zone = timetableTimeZone('Doha');
const isoCalendar = new Intl.DateTimeFormat('sv-SE', { timeZone: zone, calendar: 'iso8601', dateStyle: 'short' });
export function scheduledDay(time: number) { return isoCalendar.format(time); }

export function scheduledLineTime(window: ReturnType<typeof fastingWindow>, slots: ReturnType<typeof slotTimes>, { slot, timing }: ScheduledLine) {
  const chosen = timing?.kind === 'fixed-clock'
    ? fixedTimeInWindow(window, timing.localTime, timing.timeZone)
    : slot && slots[slot];
  return chosen ? Date.parse(chosen) - (timing?.kind === 'before-meal' ? timing.minutes * 60_000 : 0) : null;
}

export function bandSchedule(city: string, lines: readonly ScheduledLine[], now: number) {
  const dates = [-1, 0, 1].map((day) => scheduledDay(now + day * 86_400_000));
  const times = new Set<number>();
  for (const date of dates) {
    let window;
    try { window = fastingWindow(city, date); } catch { continue; }
    const slots = slotTimes(window, null);
    for (const line of lines) {
      const time = scheduledLineTime(window, slots, line);
      if (time !== null && time >= Date.parse(window.doseWindow.start) && time < Date.parse(window.doseWindow.end) && time >= now) {
        times.add(time);
      }
    }
  }
  return [...times].sort((a, b) => a - b);
}
