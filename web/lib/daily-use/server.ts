import 'server-only';

import { z } from 'zod';
import { wallTime } from '../clock';
import { clockAccountSchema } from '../clock/types';
import { drugCatalog } from '../contracts/drugs';
import { loadPatientPlan } from '../patient-plan/server';
import type { PatientPlan, PatientPlanState } from '../patient-plan/model';
import { readSupabaseAccessToken, requestSupabase, requestSupabaseAsService } from '../supabase/session';
import { dailyDoses, dosesOn, withLogs } from './history';
import { doseLogSchema, doseOccurrenceId, type DoseUpdate } from './occurrence';
import { nightBeforeMs } from './stage';
import { checkInAlert, checkInSchema, type CheckIn } from './safety';

export async function dailyNow(token: string) {
  const account = await requestSupabase('/rest/v1/rpc/clock_account', {}, token);
  if (!account.ok) throw new Error('Daily clock unavailable');
  const identity = clockAccountSchema.parse(await account.json());
  return new Date(wallTime() + (identity?.demo?.offsetMs ?? 0));
}

type Account = Pick<PatientPlanState, 'city' | 'fake'>;

export async function readDailyDetails(active: PatientPlan, account: Account) {
  const token = await readSupabaseAccessToken();
  if (!token) throw new Error('Patient session missing');
  const at = await dailyNow(token);
  const doses = await dailyDoses(account, active, at);
  const details = await requestSupabase('/rest/v1/rpc/patient_daily_details', {
    version_id: active.id, occurrence_ids: doses?.map(({ id }) => id) ?? [],
  }, token);
  if (!details.ok) throw new Error('Daily log unavailable');
  const { logs, openAlert } = z.object({ logs: doseLogSchema, openAlert: z.uuid().nullable() }).parse(await details.json());
  return { openAlert, doses: doses && withLogs(doses, logs) };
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

async function activePatient() {
  const [token, state] = await Promise.all([readSupabaseAccessToken(), loadPatientPlan()]);
  if (!token || state.kind !== 'ready' || !state.plan.active) return null;
  return { token, plan: state.plan, active: state.plan.active };
}

export async function recordCheckIn(input: unknown) {
  const checkIn = checkInSchema.safeParse(input);
  if (!checkIn.success) return false;
  const patient = await activePatient();
  if (!patient) return false;
  const at = await dailyNow(patient.token);
  return writeDailyCheckIn(patient.plan.patientId, patient.active.id, checkIn.data, at);
}

export async function acknowledgeAlert(input: unknown) {
  const id = z.uuid().safeParse(input);
  const token = await readSupabaseAccessToken();
  if (!id.success || !token) return false;
  const response = await requestSupabase('/rest/v1/rpc/acknowledge_daily_check_in', { entry_id: id.data }, token);
  return response.ok && await response.json() === true;
}

// "at" is the time of the patient's tap. False means the server will never accept this record. An outage throws.
export async function writeDailyDose(
  account: Account & Pick<PatientPlanState, 'patientId'>, active: PatientPlan,
  update: DoseUpdate, at: Date,
) {
  if (active.id !== update.versionId) return false;
  const scheduledAt = Date.parse(update.scheduledAt);
  const isDose = ({ line, time }: { line: { id: string }; time: number }) => line.id === update.lineId && time === scheduledAt;
  const early = scheduledAt - at.getTime();
  // A dose taken before midnight can be the one of the next morning.
  const dose = dosesOn(account, active, at)?.find(isDose)
    ?? (early > 0 && early <= nightBeforeMs ? dosesOn(account, active, new Date(scheduledAt))?.find(isDose) : undefined);
  if (!dose) return false;
  const occurrence = await doseOccurrenceId(dose.line.id, scheduledAt);
  // Once the time has passed, "not recorded" would raise a missed dose, so the patient corrects the answer instead.
  if (update.status === 'cleared' && at.getTime() >= dose.closes) return false;
  const response = update.status === 'cleared'
    ? await requestSupabaseAsService('/rest/v1/rpc/clear_daily_dose', {
      owner_id: account.patientId, version_id: active.id, occurrence_id: occurrence,
    })
    : await requestSupabaseAsService('/rest/v1/rpc/record_daily_dose', {
      owner_id: account.patientId, version_id: active.id, line_id: dose.line.id,
      occurrence_id: occurrence, recorded_at: at.toISOString(), new_status: update.status,
    });
  if (!response.ok) throw new Error('The dose could not be saved');
  return await response.json() === true;
}
