import 'server-only';

import { findDrug } from '../engine/plan';
import { readSupabaseAccessToken, requestSupabase } from '../supabase/session';
import { reportsSchema, type ReportPatient } from './model';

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
