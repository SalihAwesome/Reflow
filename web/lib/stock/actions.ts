'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { readSupabaseAccessToken, requestSupabase } from '../supabase/session';
import { typedNumber } from './model';

export type StockResult = { kind: 'saved' | 'removed' | 'invalid' | 'unavailable' };

const half = z.number().multipleOf(0.5);
const amounts = z.object({ units: half.min(0).max(100_000), perDose: half.min(0.5).max(1000) });

export async function saveStock(medicine: string, _previous: StockResult | null, form: FormData): Promise<StockResult> {
  const remove = form.get('intent') === 'remove';
  const read = (field: string) => typedNumber(String(form.get(field) ?? ''));
  const typed = remove ? null : amounts.safeParse({ units: read('units'), perDose: read('perDose') });
  if (!z.uuid().safeParse(medicine).success || (typed && !typed.success)) return { kind: 'invalid' };
  try {
    const token = await readSupabaseAccessToken();
    if (!token) return { kind: 'unavailable' };
    const response = await requestSupabase('/rest/v1/rpc/set_medicine_stock',
      { medicine, units: typed?.data.units ?? null, per_dose: typed?.data.perDose ?? null }, token);
    if (!response.ok || await response.json() !== true) return { kind: 'unavailable' };
  } catch {
    return { kind: 'unavailable' };
  }
  revalidatePath('/[lang]/plan', 'page');
  revalidatePath('/[lang]', 'page');
  return { kind: remove ? 'removed' : 'saved' };
}
