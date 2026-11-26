import { z } from 'zod';
import timetable from '../../generated/shared/timetables/doha-ramadan-2027.json';
import { missingSchema, parseUtcTime, utcTimeSchema, type UtcTime } from '../contracts';
import type { FastingWindow, FastingWindowService } from './index';

// Doha is the only city with a timetable. The profile screen offers no other.
export const supportedCities = ['Doha'] as const;
export type SupportedCity = (typeof supportedCities)[number];
const timeZones: Record<SupportedCity, string> = { Doha: 'Asia/Qatar' };
export const timetableTimeZone = (city: string): string => timeZones[requireCity(city)];

const unchecked = z.strictObject({
  value: z.null(),
  reason: z.literal('Not checked against the official timetable.'),
});
const timetableSchema = z.strictObject({
  fake: z.literal(false),
  city: z.literal('Doha'),
  timeZone: z.literal('Asia/Qatar'),
  status: z.literal('unverified'),
  source: z.string().min(1),
  officialCheck: missingSchema,
  ramadanStart: missingSchema,
  coverage: z.strictObject({ from: z.iso.date(), to: z.iso.date(), reason: z.string().min(1) }),
  days: z.array(z.strictObject({
    date: z.iso.date(),
    fajr: utcTimeSchema,
    maghrib: utcTimeSchema,
    officialCheck: unchecked,
  })).min(1).refine(
    (days) => days.every((day, index) => index === 0
      || Date.parse(day.date) - Date.parse(days[index - 1].date) === 86_400_000),
    'Timetable days must be consecutive dates, because the next fajr is the next row.',
  ),
});

export const dohaTimetable = timetableSchema.parse(timetable);
const dayIndex = new Map(dohaTimetable.days.map((day, index) => [day.date, index]));

function requireCity(city: string): SupportedCity {
  const found = supportedCities.find((name) => name === city);
  if (!found) throw new Error(`Reflow has a timetable for only Doha, not ${city}.`);
  return found;
}

const minutesBetween = (from: UtcTime, to: UtcTime) => (Date.parse(to) - Date.parse(from)) / 60_000;

// The window for doses runs from maghrib to the next fajr. A date the table
// does not hold, or its last day with no next fajr, has no window. The caller
// gets an error, never a guessed time.
export const fastingWindow: FastingWindowService = (city, date) => {
  requireCity(city);
  const parsedDate = z.iso.date().parse(date);
  const index = dayIndex.get(parsedDate);
  const today = index === undefined ? undefined : dohaTimetable.days[index];
  const tomorrow = index === undefined ? undefined : dohaTimetable.days[index + 1];
  if (!today || !tomorrow) {
    throw new Error(`There is no timetable for Doha on ${parsedDate} and the day after it.`);
  }
  return {
    city: 'Doha',
    date: parsedDate,
    fajr: today.fajr,
    maghrib: today.maghrib,
    nextFajr: tomorrow.fajr,
    fastingMinutes: minutesBetween(today.fajr, today.maghrib),
    doseWindow: { start: today.maghrib, end: tomorrow.fajr },
    source: `${dohaTimetable.source} This day is not checked against the official timetable.`,
    provenance: 'timetable',
    fake: false,
    status: 'unverified',
  };
};

const clockTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Expected a 24-hour HH:mm time.');
const patientWindowInput = z.strictObject({
  city: z.string(),
  date: z.iso.date(),
  fastStart: clockTime,
  fastEnd: clockTime,
});
export type PatientWindowInput = z.input<typeof patientWindowInput>;

// The zone's offset from UTC at one instant, in milliseconds.
function zoneOffset(instant: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric',
    hour: 'numeric', minute: 'numeric', second: 'numeric',
  }).formatToParts(instant);
  const field = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value);
  const wall = Date.UTC(field('year'), field('month') - 1, field('day'), field('hour'), field('minute'), field('second'));
  return wall - instant;
}

// A wall-clock time in the zone, as a UTC instant. The second pass corrects
// the offset when the first guess lands across an offset change.
export function zonedTime(date: string, time: string, dayOffset: number, timeZone: string): UtcTime {
  const [year, month, day] = date.split('-').map(Number);
  const [hour, minute] = time.split(':').map(Number);
  const wall = Date.UTC(year, month - 1, day + dayOffset, hour, minute);
  const first = wall - zoneOffset(wall, timeZone);
  const instant = wall - zoneOffset(first, timeZone);
  return parseUtcTime(new Date(instant).toISOString().replace(/\.000Z$/, 'Z'));
}

export function fixedTimeInWindow(window: FastingWindow, localTime: string, timeZone: string): UtcTime | null {
  if (timeZone !== timetableTimeZone(window.city) || !clockTime.safeParse(localTime).success) return null;
  const start = Date.parse(window.doseWindow.start);
  const end = Date.parse(window.doseWindow.end);
  return [0, 1].map((offset) => zonedTime(window.date, localTime, offset, timeZone))
    .find((time) => Date.parse(time) >= start && Date.parse(time) < end) ?? null;
}

// Use the full table, including its boundary dates, while the Ramadan start is unconfirmed.
// Checking local days also covers the end rows, which lack a complete overnight window.
export function firstFastingDateForClock(city: string, localTime: string): string | undefined {
  const timeZone = timetableTimeZone(city);
  return dohaTimetable.days.find(({ date, fajr, maghrib }) => {
    const time = zonedTime(date, localTime, 0, timeZone);
    return Date.parse(time) >= Date.parse(fajr) && Date.parse(time) < Date.parse(maghrib);
  })?.date;
}

// A window that the patient gives, for a night shift. The brief says it comes
// from the patient's own sleep and meal times: the fast starts at fastStart on
// the date and ends at the next fastEnd, which may fall after midnight. The
// dose window runs from the end of the fast to the next start of the fast.
export function patientFastingWindow(input: PatientWindowInput): FastingWindow {
  const { city, date, fastStart, fastEnd } = patientWindowInput.parse(input);
  const timeZone = timeZones[requireCity(city)];
  if (fastStart === fastEnd) throw new Error('The fast must start and end at different times.');
  const endDay = fastEnd > fastStart ? 0 : 1;
  const start = zonedTime(date, fastStart, 0, timeZone);
  const end = zonedTime(date, fastEnd, endDay, timeZone);
  const nextStart = zonedTime(date, fastStart, 1, timeZone);
  return {
    city,
    date,
    fajr: start,
    maghrib: end,
    nextFajr: nextStart,
    fastingMinutes: minutesBetween(start, end),
    doseWindow: { start: end, end: nextStart },
    source: 'patient-entered sleep and meal times, not confirmed by a pharmacist',
    provenance: 'patient-entered',
    fake: false,
    status: 'unverified',
  };
}
