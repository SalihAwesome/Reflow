'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { readSupabaseAccessToken, requestSupabase } from '../supabase/session';
import { normalDoseSchema } from './model';

export type SwitchBackStatus = 'idle' | 'approved' | 'invalid' | 'changed' | 'held' | 'error';

export async function approveNormalSchedule(
  version: string,
  medicines: readonly { id: string; frequency: number; wholeDoses: boolean }[],
  _: SwitchBackStatus,
  form: FormData,
): Promise<SwitchBackStatus> {
  const source = z.uuid().safeParse(version);
  if (!source.success) return 'invalid';
  const doses = normalDoseSchema.array().nonempty().safeParse(medicines.flatMap(({ id, frequency }) =>
    Array.from({ length: frequency }, (_, index) => ({
      medicineId: id,
      localTime: form.get(id + '-time-' + index),
      quantity: form.get(id + '-quantity-' + index),
      prescriber: form.get(id + '-prescriber'),
    })),
  ));
  if (!doses.success) return 'invalid';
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
    revalidatePath('/[lang]', 'layout');
    return 'approved';
  } catch {
    return 'error';
  }
}
