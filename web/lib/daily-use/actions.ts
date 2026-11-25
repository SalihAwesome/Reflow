'use server';

import { z } from 'zod';
import { loadPatientPlan } from '../patient-plan/server';
import { readSupabaseAccessToken, requestSupabase } from '../supabase/session';
import { doseUpdateSchema } from './occurrence';
import { checkInSchema } from './safety';
import { dailyNow, writeDailyCheckIn, writeDailyDose } from './server';

async function activePatient() {
  const [token, state] = await Promise.all([readSupabaseAccessToken(), loadPatientPlan()]);
  if (!token || state.kind !== 'ready' || !state.plan.active) return null;
  return { token, plan: state.plan, active: state.plan.active };
}

export async function saveCheckIn(input: unknown) {
  const checkIn = checkInSchema.safeParse(input);
  if (!checkIn.success) return false;
  const patient = await activePatient();
  if (!patient) return false;
  const at = await dailyNow(patient.token);
  return writeDailyCheckIn(patient.plan.patientId, patient.active.id, checkIn.data, at);
}

export async function saveDose(input: unknown) {
  const update = doseUpdateSchema.safeParse(input);
  if (!update.success) return false;
  const patient = await activePatient();
  if (!patient) return false;
  const at = await dailyNow(patient.token);
  return writeDailyDose(patient.plan.patientId, patient.plan.city, patient.active, update.data, at);
}

export async function acknowledgeCheckIn(input: unknown) {
  const id = z.uuid().safeParse(input);
  const token = await readSupabaseAccessToken();
  if (!id.success || !token) return false;
  const response = await requestSupabase('/rest/v1/rpc/acknowledge_daily_check_in', { entry_id: id.data }, token);
  return response.ok && await response.json() === true;
}
