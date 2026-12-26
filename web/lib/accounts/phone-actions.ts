'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { readSupabaseAccessToken, requestSupabase } from '../supabase/session';
import { phoneDigits, phoneNumber } from './phone';

export type PhoneResult = { kind: 'saved' | 'removed' | 'invalid' | 'demo' | 'unavailable' };

export async function savePhone(_previous: PhoneResult | null, form: FormData): Promise<PhoneResult> {
  const remove = form.get('intent') === 'remove';
  const typed = form.get('phone');
  const number = remove ? '' : phoneDigits(typeof typed === 'string' ? typed : '');
  if (!remove && !phoneNumber.safeParse(number).success) return { kind: 'invalid' };
  try {
    const token = await readSupabaseAccessToken();
    if (!token) return { kind: 'unavailable' };
    const response = await requestSupabase('/rest/v1/rpc/set_my_phone', { new_phone: number }, token);
    if (!response.ok) return { kind: 'unavailable' };
    const answer = z.enum(['saved', 'invalid', 'demo']).parse(await response.json());
    if (answer !== 'saved') return { kind: answer };
  } catch {
    return { kind: 'unavailable' };
  }
  revalidatePath('/[lang]/profile', 'page');
  return { kind: remove ? 'removed' : 'saved' };
}
