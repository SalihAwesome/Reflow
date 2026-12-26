import { timetableTimeZone, zonedTime } from '../engine/fasting-window';
import type { SlotId } from '../contracts';

// The same rule as the Android app (DoseStage.kt). stage-vectors.ts writes the cases both are tested against.
const minuteMs = 60_000;
// Hospitals give time-critical medicines within half an hour of their time (ISMP, 2011).
export const doseMarginMs = 30 * minuteMs;
// Two doses of one medicine in less than an hour are more likely a mistake than a plan.
export const repeatMs = 60 * minuteMs;

export type DoseStage = 'not-yet' | 'due' | 'past';
export type StagedDose = { id: string; medicineId: string; slot: SlotId | null; time: number; takenAt: number | null };

export const staged = (dose: {
  id: string; medicineId: string; slot: SlotId | null; scheduledAt: string; log?: { taken_at: string | null };
}): StagedDose => ({
  id: dose.id, medicineId: dose.medicineId, slot: dose.slot, time: Date.parse(dose.scheduledAt),
  takenAt: dose.log?.taken_at ? Date.parse(dose.log.taken_at) : null,
});

// Before iftar the patient is fasting, so an iftar dose has no margin.
export const doseOpens = ({ slot, time }: Pick<StagedDose, 'slot' | 'time'>) => slot === 'iftar' ? time : time - doseMarginMs;

// Half a minute in, so a small difference between the clocks can't show the minute before.
export const onTime = (time: number) => time + minuteMs / 2;

export function doseStage(dose: Pick<StagedDose, 'slot' | 'time'>, now: number): DoseStage {
  if (now < doseOpens(dose)) return 'not-yet';
  return now < dose.time + doseMarginMs ? 'due' : 'past';
}

export const takenEarly = (dose: Pick<StagedDose, 'slot' | 'time' | 'takenAt'>) =>
  dose.takenAt !== null && dose.takenAt < doseOpens(dose);

const otherTakes = (doses: readonly StagedDose[], dose: StagedDose) =>
  doses.filter((other) => other.id !== dose.id && other.medicineId === dose.medicineId);

const latest = (times: (number | null)[]) => {
  const known = times.filter((time) => time !== null);
  return known.length ? Math.max(...known) : null;
};

// When the patient last took this medicine as another dose of the day.
export const lastTaken = (doses: readonly StagedDose[], dose: StagedDose) =>
  latest(otherTakes(doses, dose).map(({ takenAt }) => takenAt));

// When the patient took this medicine less than an hour away from `at`, although the plan has more time between the two doses.
export const takenAround = (doses: readonly StagedDose[], dose: StagedDose, at: number) => latest(otherTakes(doses, dose)
  .filter(({ time, takenAt }) => Math.abs(time - dose.time) >= repeatMs && takenAt !== null && Math.abs(at - takenAt) < repeatMs)
  .map(({ takenAt }) => takenAt));

const timeZone = timetableTimeZone('Doha');

export const clockValue = (at: number) =>
  new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(at);

// Suhoor before midnight belongs to the dose of the next morning. Further away, the patient more likely mistyped the time.
export const nightBeforeMs = 6 * 60 * minuteMs;

// The moment of the clock time "HH:MM" on the day of the dose, or on the evening before it. null when that time has not come yet.
export function namedTime(doseTime: number, value: string, now: number) {
  const day = new Intl.DateTimeFormat('sv-SE', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(doseTime);
  const start = Date.parse(zonedTime(day, value, 0, timeZone));
  if (start <= now) return Math.min(onTime(start), now);
  const evening = Date.parse(zonedTime(day, value, -1, timeZone));
  return evening <= now && doseTime - evening <= nightBeforeMs ? Math.min(onTime(evening), now) : null;
}
