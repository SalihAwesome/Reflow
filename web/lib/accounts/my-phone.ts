import 'server-only';

import { z } from 'zod';
import { readSupabaseAccessToken, requestSupabase } from '../supabase/session';

// Null when the number could not load, so the page never shows an empty field for a number that exists.
export async function loadMyPhone() {
  try {
    const token = await readSupabaseAccessToken();
    if (!token) return null;
    const response = await requestSupabase('/rest/v1/rpc/my_phone', {}, token);
    return response.ok ? { number: z.string().nullable().parse(await response.json()) } : null;
  } catch {
    return null;
  }
}
