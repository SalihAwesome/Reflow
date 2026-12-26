import 'server-only';

import { readSupabaseAccessToken, requestSupabase } from '../supabase/session';
import { stockSchema } from './model';

// Extra help on a page, so a failed read hides it instead of failing the page.
export async function loadStock() {
  try {
    const token = await readSupabaseAccessToken();
    if (!token) return null;
    const response = await requestSupabase('/rest/v1/rpc/medicine_stock', {}, token);
    return response.ok ? stockSchema.parse(await response.json()) : null;
  } catch {
    return null;
  }
}
