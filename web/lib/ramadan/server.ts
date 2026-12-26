import 'server-only';

import { z } from 'zod';
import { findDrug } from '../engine/plan';
import { readSupabaseAccessToken, requestSupabase } from '../supabase/session';
import { normalDoseSchema, reportsSchema, type NormalMedicine, type ReportPatient, type SwitchBackStatus } from './model';

export async function loadRamadanReports() {
  try {
    const token = await readSupabaseAccessToken();
    if (!token) return { kind: 'sign-in' } as const;
    const response = await requestSupabase('/rest/v1/rpc/ramadan_reports', {}, token);
    if (!response.ok) return { kind: 'error' } as const;
    const reports = reportsSchema.nullable().parse(await response.json());
    if (!reports) return { kind: 'forbidden' } as const;
    const patients: ReportPatient[] = reports.patients.map((patient) => ({
      ...patient,
      medicines: patient.medicines.map((medicine) => ({
        ...medicine, wholeDoses: !!medicine.productId && findDrug(medicine.productId)?.noSplit === true,
      })),
    }));
    return { kind: 'ready', metrics: reports.metrics, patients } as const;
  } catch {
    return { kind: 'error' } as const;
  }
}

// The database checks how many doses each medicine gets and who must name a prescriber.
export async function approveNormalDoses(
  version: unknown, medicines: readonly Pick<NormalMedicine, 'id' | 'wholeDoses'>[], input: unknown,
): Promise<SwitchBackStatus> {
  const source = z.uuid().safeParse(version);
  const doses = normalDoseSchema.array().nonempty().safeParse(input);
  if (!source.success || !doses.success) return 'invalid';
  const whole = new Set(medicines.filter(({ wholeDoses }) => wholeDoses).map(({ id }) => id));
  if (doses.data.some(({ medicineId, quantity }) => whole.has(medicineId) && !Number.isInteger(quantity))) return 'invalid';
  try {
    const token = await readSupabaseAccessToken();
    if (!token) return 'error';
    const response = await requestSupabase('/rest/v1/rpc/approve_normal_schedule', {
      source_version: source.data,
      doses: doses.data,
    }, token);
    if (!response.ok) {
      const dbError = z.object({ code: z.string(), hint: z.string().nullish() }).safeParse(await response.json().catch(() => null));
      if (dbError.success && dbError.data.code === '22023') return 'invalid';
      if (dbError.success && dbError.data.code === '55000') return dbError.data.hint === 'review-required' ? 'held' : 'changed';
      return 'error';
    }
    return 'approved';
  } catch {
    return 'error';
  }
}
