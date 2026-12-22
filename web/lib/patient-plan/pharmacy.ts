import 'server-only';

import { z } from 'zod';
import { readSupabaseAccessToken, requestSupabase } from '../supabase/session';

const pharmacySchema = z.object({ name: z.string().min(1), phone: z.string().regex(/^\+?[0-9]{6,15}$/).nullable() });

export type Pharmacy = z.infer<typeof pharmacySchema>;

// The contact row is extra help on a page, so a failed read hides it instead of failing the page.
export async function loadPharmacy() {
  const token = await readSupabaseAccessToken();
  if (!token) return null;
  try {
    const response = await requestSupabase('/rest/v1/rpc/patient_pharmacy', {}, token);
    return response.ok ? pharmacySchema.nullable().parse(await response.json()) : null;
  } catch {
    return null;
  }
}
