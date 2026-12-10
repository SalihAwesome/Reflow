'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { readSupabaseAccessToken, requestSupabase } from '../supabase/session';

export type Acceptance = 'idle' | 'accepted' | 'stale' | 'held' | 'unavailable';

const databaseError = z.object({ hint: z.string().nullish() });

export async function acceptPatientPlan(_: Acceptance, form: FormData): Promise<Acceptance> {
  const version = z.uuid().safeParse(form.get('version'));
  if (!version.success) return 'stale';
  let response: Response;
  try {
    const token = await readSupabaseAccessToken();
    if (!token) return 'unavailable';
    response = await requestSupabase('/rest/v1/rpc/accept_plan_version', { version_id: version.data }, token);
  } catch {
    return 'unavailable';
  }
  if (response.ok) {
    revalidatePath('/[lang]', 'layout');
    return 'accepted';
  }
  if (response.status >= 500) return 'unavailable';
  const error = databaseError.safeParse(await response.json().catch(() => null));
  revalidatePath('/[lang]', 'layout');
  return error.data?.hint === 'review-required' ? 'held' : 'stale';
}
