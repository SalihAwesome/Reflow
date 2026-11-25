import 'server-only';

import { z } from 'zod';
import { wallTime } from '../clock';
import { clockAccountSchema } from '../clock/types';
import { drugCatalog } from '../contracts/drugs';
import { buildPatientDay } from '../patient-plan/schedule';
import type { PatientPlan } from '../patient-plan/model';
import { readSupabaseAccessToken, requestSupabase, requestSupabaseAsService } from '../supabase/session';
import { doseLogSchema, doseOccurrenceId, type DoseUpdate } from './occurrence';
import { checkInAlert, type CheckIn } from './safety';

export async function dailyNow(token: string) {
  const account = await requestSupabase('/rest/v1/rpc/clock_account', {}, token);
  if (!account.ok) throw new Error('Daily clock unavailable');
  const identity = clockAccountSchema.parse(await account.json());
  return new Date(wallTime() + (identity?.demo?.offsetMs ?? 0));
}

export async function readDailyDetails(active: PatientPlan, city: string) {
  const token = await readSupabaseAccessToken();
  if (!token) throw new Error('Patient session missing');
  const at = await dailyNow(token);
  const day = buildPatientDay(city, [active], at);
  const occurrences = day && await Promise.all(day.today.map(async ({ line, time }) => ({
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
  patientId: string, city: string, active: PatientPlan,
  update: DoseUpdate, at: Date,
) {
  if (active.id !== update.versionId) return false;
  const scheduledAt = Date.parse(update.scheduledAt);
  const dose = buildPatientDay(city, [active], at)?.today.find(({ line, time }) =>
    line.id === update.lineId && time === scheduledAt);
  if (!dose) return false;
  const response = await requestSupabaseAsService('/rest/v1/rpc/record_daily_dose', {
    owner_id: patientId, version_id: active.id, line_id: dose.line.id,
    occurrence_id: await doseOccurrenceId(dose.line.id, scheduledAt), recorded_at: at.toISOString(), new_status: update.status,
  });
  return response.ok && await response.json() === true;
}
