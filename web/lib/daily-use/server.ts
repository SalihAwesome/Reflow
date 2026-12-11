import 'server-only';

import { z } from 'zod';
import { wallTime } from '../clock';
import { clockAccountSchema } from '../clock/types';
import { drugCatalog } from '../contracts/drugs';
import { buildPatientDay, patientScheduleTime } from '../patient-plan/schedule';
import type { PatientPlan, PatientPlanState } from '../patient-plan/model';
import { readSupabaseAccessToken, requestSupabase, requestSupabaseAsService } from '../supabase/session';
import { doseLogSchema, doseOccurrenceId, type DoseUpdate } from './occurrence';
import { checkInAlert, type CheckIn } from './safety';

export async function dailyNow(token: string) {
  const account = await requestSupabase('/rest/v1/rpc/clock_account', {}, token);
  if (!account.ok) throw new Error('Daily clock unavailable');
  const identity = clockAccountSchema.parse(await account.json());
  return new Date(wallTime() + (identity?.demo?.offsetMs ?? 0));
}

type Account = Pick<PatientPlanState, 'city' | 'fake'>;

// Demo doses come from the demo day and move back to today, so each real day has its own records.
function dosesToday({ city, fake }: Account, active: PatientPlan, at: Date) {
  const planned = patientScheduleTime(city, active, at, fake);
  const shift = at.getTime() - planned.getTime();
  return buildPatientDay(city, [active], planned)?.today.map(({ line, time }) => ({ line, time: time + shift })) ?? null;
}

export async function readDailyDetails(active: PatientPlan, account: Account) {
  const token = await readSupabaseAccessToken();
  if (!token) throw new Error('Patient session missing');
  const at = await dailyNow(token);
  const today = dosesToday(account, active, at);
  const occurrences = today && await Promise.all(today.map(async ({ line, time }) => ({
    id: await doseOccurrenceId(line.id, time),
    lineId: line.id,
    name: line.name,
    versionId: active.id,
    scheduledAt: new Date(time).toISOString(),
  })));
  const details = await requestSupabase('/rest/v1/rpc/patient_daily_details', {
    version_id: active.id, occurrence_ids: occurrences?.map(({ id }) => id) ?? [],
  }, token);
  if (!details.ok) throw new Error('Daily log unavailable');
  const { logs, openAlert } = z.object({ logs: doseLogSchema, openAlert: z.uuid().nullable() }).parse(await details.json());
  const byId = new Map(logs.map((log) => [log.dose_id, log]));
  return { openAlert, doses: occurrences?.map((dose) => ({ ...dose, log: byId.get(dose.id) })) ?? null };
}

export function needsGlucoseChecks(productIds: readonly (string | null | undefined)[]) {
  return drugCatalog.drugs.some(({ id, atc }) => productIds.includes(id)
    && (atc.code.startsWith('A10A') || atc.code.startsWith('A10BB')));
}

export async function writeDailyCheckIn(patientId: string, versionId: string, checkIn: CheckIn, at: Date) {
  const response = await requestSupabaseAsService('/rest/v1/rpc/record_daily_check_in', {
    entry_id: checkIn.id, owner_id: patientId, version_id: versionId, recorded_at: at.toISOString(),
    reading_value: checkIn.reading?.value ?? null, reading_unit: checkIn.reading?.unit ?? null,
    reported_symptoms: checkIn.symptoms, broke_fast: checkIn.brokeFast, alert_type: checkInAlert(checkIn),
  });
  return response.ok && await response.json() === true;
}

export async function writeDailyDose(
  { patientId, ...account }: Account & Pick<PatientPlanState, 'patientId'>, active: PatientPlan,
  update: DoseUpdate, at: Date,
) {
  if (active.id !== update.versionId) return false;
  const scheduledAt = Date.parse(update.scheduledAt);
  const dose = dosesToday(account, active, at)?.find(({ line, time }) =>
    line.id === update.lineId && time === scheduledAt);
  if (!dose) return false;
  const response = await requestSupabaseAsService('/rest/v1/rpc/record_daily_dose', {
    owner_id: patientId, version_id: active.id, line_id: dose.line.id,
    occurrence_id: await doseOccurrenceId(dose.line.id, scheduledAt), recorded_at: at.toISOString(), new_status: update.status,
  });
  return response.ok && await response.json() === true;
}
