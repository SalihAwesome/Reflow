import 'server-only';

import { readSupabaseAccessToken, requestSupabase } from '../supabase/session';
import { reportsSchema } from './model';

export async function loadRamadanReports() {
  try {
    const token = await readSupabaseAccessToken();
    if (!token) return { kind: 'sign-in' } as const;
    const response = await requestSupabase('/rest/v1/rpc/ramadan_reports', {}, token);
    if (!response.ok) return { kind: 'error' } as const;
    const reports = reportsSchema.nullable().parse(await response.json());
    return reports ? { kind: 'ready', ...reports } as const : { kind: 'sign-in' } as const;
  } catch {
    return { kind: 'error' } as const;
  }
}
