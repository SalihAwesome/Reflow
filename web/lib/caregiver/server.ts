import 'server-only';

import { readSupabaseAccessToken, requestSupabase } from '../supabase/session';
import { caregiverContextSchema } from './model';

export async function loadCaregiver() {
  const token = await readSupabaseAccessToken();
  if (!token) return { kind: 'sign-in' } as const;
  try {
    const response = await requestSupabase('/rest/v1/rpc/caregiver_context', {}, token);
    if (response.status === 401 || response.status === 403) return { kind: 'sign-in' } as const;
    if (!response.ok) return { kind: 'unavailable' } as const;
    const data = caregiverContextSchema.nullable().parse(await response.json());
    return data ? { kind: 'ready', data } as const : { kind: 'wrong-role' } as const;
  } catch {
    return { kind: 'unavailable' } as const;
  }
}
