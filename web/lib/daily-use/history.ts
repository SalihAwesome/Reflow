import { z } from 'zod';
import { timetableTimeZone, zonedTime } from '../engine/fasting-window';
import { patientPlanSchema, type PatientPlan, type PatientPlanState } from '../patient-plan/model';
import { buildPatientDay, doseCloses, patientScheduleTime, type ScheduledLine } from '../patient-plan/schedule';
import { doseLogSchema, doseOccurrenceId, type DoseLogEntry } from './occurrence';
import { breakFast, symptomSchema, units } from './safety';

const moment = z.iso.datetime({ offset: true });
const readingSchema = z.object({
  id: z.uuid(), occurredAt: moment, value: z.number().nullable(), unit: z.enum(units).nullable(),
  symptoms: z.array(symptomSchema), brokeFast: z.boolean(),
});
export const patientRecordSchema = z.object({
  patientId: z.uuid(), name: z.string(), city: z.string(), fake: z.boolean(),
  versions: z.array(z.object({ acceptedAt: moment, endedAt: moment.nullable(), plan: patientPlanSchema })),
  logs: doseLogSchema,
  checkIns: z.array(readingSchema).nullable(),
});

export type PatientRecord = z.infer<typeof patientRecordSchema>;
export type CheckInEntry = z.infer<typeof readingSchema>;
export type HistoryDose = {
  id: string; line: ScheduledLine; time: number; closes: number; log: DoseLogEntry | null;
};
export type HistoryDay = { date: string; doses: HistoryDose[]; checkIns: CheckInEntry[] };
type Account = Pick<PatientPlanState, 'city' | 'fake'>;

// The doses of the calendar day that holds `at`. Demo doses come from the demo day and move to that day,
// so each real day has its own records.
export function dosesOn({ city, fake }: Account, plan: PatientPlan, at: Date) {
  const planned = patientScheduleTime(city, plan, at, fake);
  const shift = at.getTime() - planned.getTime();
  return buildPatientDay(city, [plan], planned)?.today.map((dose) => ({
    line: dose.line, time: dose.time + shift, closes: doseCloses(dose) + shift,
  })) ?? null;
}

// The doses of that day with the IDs the server stores their records under.
export async function dailyDoses(account: Account, plan: PatientPlan, at: Date) {
  const doses = dosesOn(account, plan, at);
  return doses && Promise.all(doses.map(async ({ line, time, closes }) => ({
    id: await doseOccurrenceId(line.id, time),
    lineId: line.id,
    medicineId: line.medicineId,
    name: line.name,
    versionId: plan.id,
    slot: line.slot,
    scheduledAt: new Date(time).toISOString(),
    closesAt: new Date(closes).toISOString(),
  })));
}

export type PlannedDose = NonNullable<Awaited<ReturnType<typeof dailyDoses>>>[number];
export type DailyDose = PlannedDose & { log: DoseLogEntry | undefined };

export function withLogs(doses: readonly PlannedDose[], logs: readonly DoseLogEntry[]): DailyDose[] {
  const byId = new Map(logs.map((log) => [log.dose_id, log]));
  return doses.map((dose) => ({ ...dose, log: byId.get(dose.id) }));
}

export const recordedLogs = (details: { doses: DailyDose[] | null } | null | undefined) =>
  details ? (details.doses ?? []).flatMap(({ log }) => log ?? []) : undefined;

export function localDay(at: Date, city: string) {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: timetableTimeZone(city), year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(at);
}

export function dayStart(at: Date, city: string, daysBack: number) {
  return zonedTime(localDay(at, city), '00:00', -daysBack, timetableTimeZone(city));
}

// Newest day first. A day without doses or check-ins is left out.
export async function recordDays(record: PatientRecord, at: Date, days: number): Promise<HistoryDay[]> {
  const logs = new Map(record.logs.map((log) => [log.dose_id, log]));
  const history = await Promise.all(Array.from({ length: days }, async (_, back) => {
    const noon = new Date(zonedTime(localDay(at, record.city), '12:00', -back, timetableTimeZone(record.city)));
    const date = localDay(noon, record.city);
    const doses = await Promise.all(record.versions.flatMap(({ acceptedAt, endedAt, plan }) =>
      (dosesOn(record, plan, noon) ?? []).map(async ({ line, time, closes }) => {
        const id = await doseOccurrenceId(line.id, time);
        const log = logs.get(id) ?? null;
        // The same limits as the missed-dose alert: a plan answers for the doses that start and end while it is active.
        const owned = time >= Date.parse(acceptedAt) && (!endedAt || closes <= Date.parse(endedAt));
        return owned || log ? { id, line, time, closes, log } : null;
      })));
    return {
      date,
      doses: doses.filter((dose) => dose !== null).sort((left, right) => left.time - right.time),
      checkIns: (record.checkIns ?? []).filter(({ occurredAt }) => localDay(new Date(occurredAt), record.city) === date),
    };
  }));
  return history.filter(({ doses, checkIns }) => doses.length || checkIns.length);
}

export type DoseStatus = 'taken' | 'not-taken' | 'unrecorded' | 'due' | 'later';

export function doseStatus({ log, time, closes }: Pick<HistoryDose, 'log' | 'time' | 'closes'>, now: number): DoseStatus {
  if (log && log.status !== 'pending') return log.status;
  return now >= closes ? 'unrecorded' : now >= time ? 'due' : 'later';
}

export function doseTotals(days: readonly HistoryDay[], now: number) {
  const totals = { taken: 0, 'not-taken': 0, unrecorded: 0, due: 0, later: 0 } satisfies Record<DoseStatus, number>;
  for (const dose of days.flatMap(({ doses }) => doses)) totals[doseStatus(dose, now)] += 1;
  return { ...totals, finished: totals.taken + totals['not-taken'] + totals.unrecorded };
}

const mgdlPerMmol = 18.0182;
export type GlucoseUnit = (typeof units)[number];
export type GlucoseReading = { id: string; time: number; value: number; unit: GlucoseUnit; range: 'low' | 'high' | 'within' };

export const glucoseLimits = (unit: GlucoseUnit) => {
  const key = unit === 'mg/dL' ? 'mgdl' : 'mmol';
  return { low: breakFast.limits.low[key], high: breakFast.limits.high[key] };
};

// Oldest first. Each reading is compared in the unit that the patient entered.
export function glucoseReadings(days: readonly HistoryDay[]): GlucoseReading[] {
  return days.flatMap(({ checkIns }) => checkIns.flatMap(({ id, occurredAt, value, unit }) => {
    if (value === null || unit === null) return [];
    const { low, high } = glucoseLimits(unit);
    return [{
      id, time: Date.parse(occurredAt), value, unit,
      range: value < low ? 'low' as const : value > high ? 'high' as const : 'within' as const,
    }];
  })).sort((left, right) => left.time - right.time);
}

export function inUnit({ value, unit }: Pick<GlucoseReading, 'value' | 'unit'>, target: GlucoseUnit) {
  if (unit === target) return value;
  return target === 'mg/dL' ? Math.round(value * mgdlPerMmol) : Math.round(value / mgdlPerMmol * 10) / 10;
}
