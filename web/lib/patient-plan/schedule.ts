import { demoDay } from '../clock/handlers';
import { dohaTimetable, fastingWindow, fixedTimeInWindow, timetableTimeZone, zonedTime } from '../engine/fasting-window';
import { topics } from '../contracts';
import { slotTimes } from '../engine/plan-check';
import type { PatientLine, PatientPlan } from './model';

export type { PatientPlan } from './model';
export type ScheduledLine = Extract<PatientLine, { kind: 'scheduled' }>;
export type ScheduledDose = { line: ScheduledLine; time: number; fajr: number | null };
const minuteMs = 60_000;

// After this the pharmacy counts the dose as missed. A suhoor dose ends at fajr.
export function doseCloses({ line, time, fajr }: ScheduledDose) {
  return line.slot === 'suhoor' && fajr !== null ? fajr : time + topics.slots.ordinaryDueMinutes.value * minuteMs;
}

function localDate(time: Date, timeZone: string) {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(time);
}

export function patientScheduleTime(city: string, plan: PatientPlan, at: Date, fake: boolean) {
  if (!fake || city !== dohaTimetable.city || plan.scheduleKind === 'normal') return at;
  const timeZone = timetableTimeZone(city);
  const date = localDate(at, timeZone);
  if (dohaTimetable.days.some((day) => day.date === date)) return at;
  // Preserve local time within the day and any clock reset or jump to a
  // timetable date. Only the off-timetable demo display needs a date fallback.
  const midnight = (day: string) => Date.parse(zonedTime(day, '00:00', 0, timeZone));
  return new Date(at.getTime() - midnight(date) + midnight(demoDay.date));
}

export function buildPatientDay(
  city: string,
  [active]: readonly [active: PatientPlan | null, approved?: PatientPlan | null],
  at: Date,
) {
  if (!active || city !== dohaTimetable.city) return null;
  const timeZone = timetableTimeZone(city);
  const date = localDate(at, timeZone);
  if (active.scheduleKind === 'normal') {
    const today: ScheduledDose[] = [];
    const tomorrow: ScheduledDose[] = [];
    for (const line of active.lines) {
      if (line.kind !== 'scheduled' || line.slot !== null || line.timing.timeZone !== timeZone) continue;
      today.push({ line, time: Date.parse(zonedTime(date, line.timing.localTime, 0, timeZone)), fajr: null });
      tomorrow.push({ line, time: Date.parse(zonedTime(date, line.timing.localTime, 1, timeZone)), fajr: null });
    }
    today.sort((left, right) => left.time - right.time);
    tomorrow.sort((left, right) => left.time - right.time);
    return { date, today, doses: [...today, ...tomorrow] };
  }
  const index = dohaTimetable.days.findIndex((day) => day.date === date);
  if (index < 0) return null;

  const windows = dohaTimetable.days
    .slice(Math.max(0, index - 1), Math.min(index + 2, dohaTimetable.days.length - 1))
    .map((day) => fastingWindow(city, day.date));
  const scheduled = active.lines.filter((line) => line.kind === 'scheduled');
  const doses = windows.flatMap((window) => {
    // Profiles currently collect no suhoor meal time. D1 uses the fajr fallback in that case.
    const times = slotTimes(window, null);
    const fajr = Date.parse(window.nextFajr);
    return scheduled.flatMap((line): ScheduledDose[] => {
      if (line.slot === null) {
        const time = fixedTimeInWindow(window, line.timing.localTime, line.timing.timeZone);
        return time ? [{ line, time: Date.parse(time), fajr }] : [];
      }
      return [{
        line, fajr,
        time: Date.parse(times[line.slot]) - (line.timing?.minutes ?? 0) * minuteMs,
      }];
    });
  }).sort((left, right) => left.time - right.time);
  return {
    doses, date,
    today: doses.filter(({ time }) => localDate(new Date(time), timeZone) === date),
  };
}

export function nextPatientDose(day: ReturnType<typeof buildPatientDay>, at: Date) {
  const time = at.getTime();
  const next = day?.doses.find((dose) => dose.time >= time);
  if (!next || !day) return null;
  const lines = day.doses.filter((dose) => dose.time === next.time).map(({ line }) => line);
  const slot = lines.every((line) => line.slot === next.line.slot) ? next.line.slot : null;
  return {
    slot, time: next.time, minutes: Math.ceil((next.time - time) / minuteMs),
    lines,
  };
}
