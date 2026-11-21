// Writes shared/timetables/doha-ramadan-2027.json from the adhan library.
// Run it with `node scripts/doha-timetable.mjs` from web/. A test checks that
// the committed file matches this output, so edit this script, not the JSON.
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { CalculationMethod, Coordinates, PrayerTimes } from 'adhan';

// tzdata 2026e, zone.tab, Asia/Qatar: +2517+05132 (25°17'N, 51°32'E).
const latitude = 25 + 17 / 60;
const longitude = 51 + 32 / 60;
const from = '2027-02-06';
const to = '2027-03-11';
const unchecked = { value: null, reason: 'Not checked against the official timetable.' };

const dateParts = (date) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) throw new Error(`Expected YYYY-MM-DD, got ${date}`);
  return match.slice(1).map(Number);
};
const iso = (instant) => instant.toISOString().replace(/\.000Z$/, 'Z');

// adhan reads the calendar day from the Date's local fields, so build the Date
// from local fields too. The result does not depend on the host's time zone.
export function computeDohaTimes(date) {
  const [year, month, day] = dateParts(date);
  const times = new PrayerTimes(
    new Coordinates(latitude, longitude),
    new Date(year, month - 1, day),
    CalculationMethod.Qatar(),
  );
  return { fajr: iso(times.fajr), maghrib: iso(times.maghrib) };
}

function* datesBetween(first, last) {
  dateParts(last);
  const [year, month, day] = dateParts(first);
  for (let index = 0; ; index += 1) {
    const date = new Date(Date.UTC(year, month - 1, day + index)).toISOString().slice(0, 10);
    if (date > last) return;
    yield date;
  }
}

export function buildDohaTimetable() {
  return {
    fake: false,
    city: 'Doha',
    timeZone: 'Asia/Qatar',
    status: 'unverified',
    source: 'Computed with adhan 4.4.6, CalculationMethod.Qatar (fajr angle 18 degrees), '
      + 'at 25°17\'N 51°32\'E from tzdata 2026e zone.tab for Asia/Qatar.',
    officialCheck: {
      value: null,
      reason: 'Not checked against the official timetable. prayers.qa shows only the current day, '
        + 'so the Ramadan 2027 days cannot be compared until they are published there.',
    },
    ramadanStart: {
      value: null,
      reason: 'The first day of Ramadan 1448 is not confirmed. Qatar announces it after the moon sighting.',
    },
    coverage: {
      from,
      to,
      reason: 'Covers 7 and 8 February 2027, the candidate first days from the Hijri calendars in '
        + 'Node ICU 78.3. A 30-day Ramadan from 8 February ends on 9 March, and its dose window '
        + 'needs the fajr of 10 March. The range adds one day on each side.',
    },
    days: [...datesBetween(from, to)].map((date) => ({
      date,
      ...computeDohaTimes(date),
      officialCheck: unchecked,
    })),
  };
}

if (import.meta.main) {
  const target = fileURLToPath(new URL('../../shared/timetables/doha-ramadan-2027.json', import.meta.url));
  await writeFile(target, JSON.stringify(buildDohaTimetable(), null, 2) + '\n');
  console.log(`Wrote ${target}`);
}
