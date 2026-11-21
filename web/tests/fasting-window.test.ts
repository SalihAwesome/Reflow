import { readFile } from 'node:fs/promises';
import { expect, test } from 'vitest';
import { fastingWindow } from '../lib/engine';
import {
  dohaTimetable,
  patientFastingWindow,
  supportedCities,
} from '../lib/engine/fasting-window';
import { buildDohaTimetable, computeDohaTimes } from '../scripts/doha-timetable.mjs';

const hours = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 3_600_000;

// Ramadan 1448 has no confirmed start (NEEDS HUMAN). Node's Hijri calendars
// put 1 Ramadan on 7 or 8 February 2027, so the check runs on both.
const firstDayCandidates = ['2027-02-07', '2027-02-08'];

test.each(firstDayCandidates)('first day candidate %s: dose window 11 to 12 h, fast 12 to 13 h', (date) => {
  const window = fastingWindow('Doha', date);
  const doseHours = hours(window.doseWindow.start, window.doseWindow.end);
  const fastHours = window.fastingMinutes / 60;
  console.log(`${date}: fajr ${window.fajr}, maghrib ${window.maghrib}, next fajr ${window.nextFajr}, `
    + `dose window ${doseHours.toFixed(2)} h, fast ${fastHours.toFixed(2)} h`);
  expect(doseHours).toBeGreaterThanOrEqual(11);
  expect(doseHours).toBeLessThanOrEqual(12);
  expect(fastHours).toBeGreaterThanOrEqual(12);
  expect(fastHours).toBeLessThanOrEqual(13);
});

test('returns fajr, maghrib, the next fajr, the fast length, and the dose window from the table', () => {
  const window = fastingWindow('Doha', '2027-02-08');
  const today = dohaTimetable.days.find((day) => day.date === '2027-02-08');
  const tomorrow = dohaTimetable.days.find((day) => day.date === '2027-02-09');
  expect(window).toMatchObject({
    city: 'Doha',
    date: '2027-02-08',
    fajr: today?.fajr,
    maghrib: today?.maghrib,
    nextFajr: tomorrow?.fajr,
    doseWindow: { start: today?.maghrib, end: tomorrow?.fajr },
    fake: false,
    status: 'unverified',
  });
  expect(window.fastingMinutes).toBe(hours(window.fajr, window.maghrib) * 60);
  expect(window.source).toMatch(/not checked against the official timetable/);
});

test('marks every day as not checked against the official timetable', () => {
  expect(dohaTimetable.status).toBe('unverified');
  expect(dohaTimetable.ramadanStart).toEqual({ value: null, reason: expect.any(String) });
  expect(dohaTimetable.days.length).toBeGreaterThan(29);
  for (const day of dohaTimetable.days) {
    expect(day.officialCheck).toEqual({
      value: null,
      reason: 'Not checked against the official timetable.',
    });
  }
});

test('covers every day from 6 February to 11 March 2027 with no gap', () => {
  const dates = dohaTimetable.days.map((day) => day.date);
  expect(dates[0]).toBe('2027-02-06');
  expect(dates.at(-1)).toBe('2027-03-11');
  for (let index = 1; index < dates.length; index += 1) {
    expect(Date.parse(dates[index]) - Date.parse(dates[index - 1])).toBe(86_400_000);
  }
});

test('refuses a city other than Doha and a date the table does not hold', () => {
  expect(supportedCities).toEqual(['Doha']);
  expect(() => fastingWindow('Riyadh', '2027-02-08')).toThrow(/only Doha/i);
  expect(() => fastingWindow('Doha', '2027-04-01')).toThrow(/no timetable/i);
  // The last day has no next fajr in the table, so it has no dose window.
  expect(() => fastingWindow('Doha', '2027-03-11')).toThrow(/no timetable/i);
  expect(() => fastingWindow('Doha', '8 Feb 2027')).toThrow();
});

test('the committed timetable is exactly what the generator writes', async () => {
  const committed = JSON.parse(
    await readFile(new URL('../../shared/timetables/doha-ramadan-2027.json', import.meta.url), 'utf8'),
  );
  expect(committed).toEqual(buildDohaTimetable());
});

test('every computed time is within 2 minutes of the official prayers.qa times', async () => {
  const official = JSON.parse(
    await readFile(new URL('../../shared/timetables/doha-official.json', import.meta.url), 'utf8'),
  );
  expect(official.days.length).toBeGreaterThan(0);
  let largest = { minutes: 0, label: 'none' };
  for (const day of official.days) {
    const computed = computeDohaTimes(day.date);
    for (const prayer of ['fajr', 'maghrib'] as const) {
      const local = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Qatar', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
      }).format(new Date(computed[prayer]));
      const toMinutes = (time: string) => {
        const [h, m] = time.split(':').map(Number);
        return h * 60 + m;
      };
      const gap = Math.abs(toMinutes(local) - toMinutes(day[prayer]));
      if (gap >= largest.minutes) {
        largest = { minutes: gap, label: `${day.date} ${prayer}: computed ${local}, official ${day[prayer]}` };
      }
      expect(gap).toBeLessThanOrEqual(2);
    }
  }
  console.log(`Largest gap: ${largest.minutes} min (${largest.label})`);
});

test('a patient-given window, for a night shift, comes from the patient\'s own times', () => {
  // Asia/Qatar is UTC+03:00 with no daylight saving time (tzdata 2026e).
  const window = patientFastingWindow({ city: 'Doha', date: '2027-02-10', fastStart: '07:00', fastEnd: '19:00' });
  expect(window).toMatchObject({
    city: 'Doha',
    date: '2027-02-10',
    fajr: '2027-02-10T04:00:00Z',
    maghrib: '2027-02-10T16:00:00Z',
    nextFajr: '2027-02-11T04:00:00Z',
    fastingMinutes: 720,
    doseWindow: { start: '2027-02-10T16:00:00Z', end: '2027-02-11T04:00:00Z' },
    fake: false,
    status: 'unverified',
  });
  expect(window.source).toMatch(/patient-entered/);
});

test('a patient-given fast may cross midnight', () => {
  const window = patientFastingWindow({ city: 'Doha', date: '2027-02-10', fastStart: '22:00', fastEnd: '10:00' });
  expect(window).toMatchObject({
    fajr: '2027-02-10T19:00:00Z',
    maghrib: '2027-02-11T07:00:00Z',
    nextFajr: '2027-02-11T19:00:00Z',
    fastingMinutes: 720,
  });
});

test('rejects a patient-given window that is empty or malformed', () => {
  expect(() => patientFastingWindow({ city: 'Doha', date: '2027-02-10', fastStart: '07:00', fastEnd: '07:00' })).toThrow();
  expect(() => patientFastingWindow({ city: 'Doha', date: '2027-02-10', fastStart: '7am', fastEnd: '19:00' })).toThrow();
  expect(() => patientFastingWindow({ city: 'Doha', date: '2027-02-10', fastStart: '24:00', fastEnd: '19:00' })).toThrow();
  expect(() => patientFastingWindow({ city: 'Doha', date: '2027-02-30', fastStart: '07:00', fastEnd: '19:00' })).toThrow();
  expect(() => patientFastingWindow({ city: 'Riyadh', date: '2027-02-10', fastStart: '07:00', fastEnd: '19:00' }))
    .toThrow(/only Doha/i);
});
