import 'server-only';

import { readSupabaseAccessToken, requestSupabase } from '../supabase/session';
import { dayStart, patientRecordSchema, recordDays } from './history';
import { dailyNow } from './server';

export async function loadPatientRecord(patientId: string, days: number) {
  const token = await readSupabaseAccessToken();
  if (!token) return { kind: 'sign-in' } as const;
  try {
    const at = await dailyNow(token);
    const response = await requestSupabase('/rest/v1/rpc/patient_record', {
      target_patient: patientId, since: dayStart(at, 'Doha', days - 1),
    }, token);
    if (response.status === 401) return { kind: 'sign-in' } as const;
    if (!response.ok) return { kind: 'unavailable' } as const;
    const record = patientRecordSchema.nullable().parse(await response.json());
    if (!record) return { kind: 'forbidden' } as const;
    return { kind: 'ready', record, at: at.getTime(), days: await recordDays(record, at, days) } as const;
  } catch {
    return { kind: 'unavailable' } as const;
  }
}

export type LoadedRecord = Extract<Awaited<ReturnType<typeof loadPatientRecord>>, { kind: 'ready' }>;
