'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { changeAsAdmin, rejectRequest } from './access';

export type AccessResult = { kind: 'saved' | 'invalid' | 'unavailable' };

const phoneNumber = z.string().regex(/^\+?[0-9]{6,15}$/);
const latinDigits = (value: string) => value.replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x660)).replace(/[\s().-]/g, '');

async function run(work: () => Promise<boolean>): Promise<AccessResult> {
  try {
    if (!await work()) return { kind: 'unavailable' };
  } catch {
    return { kind: 'unavailable' };
  }
  revalidatePath('/[lang]/console/access', 'page');
  return { kind: 'saved' };
}

export async function decideRequest(request: string, _previous: AccessResult | null, form: FormData): Promise<AccessResult> {
  const id = z.uuid().safeParse(request);
  if (!id.success) return { kind: 'invalid' };
  if (form.get('decision') === 'reject') return run(() => rejectRequest(id.data));
  const pharmacy = z.uuid().safeParse(form.get('pharmacy'));
  if (form.get('decision') !== 'approve' || !pharmacy.success) return { kind: 'invalid' };
  return run(() => changeAsAdmin('approve_pharmacist', { request: id.data, pharmacy: pharmacy.data }));
}

export async function savePharmacyPhone(pharmacy: string, _previous: AccessResult | null, form: FormData): Promise<AccessResult> {
  const id = z.uuid().safeParse(pharmacy);
  const typed = form.get('phone');
  const phone = typeof typed === 'string' ? latinDigits(typed) : null;
  if (!id.success || phone === null || (phone !== '' && !phoneNumber.safeParse(phone).success)) return { kind: 'invalid' };
  return run(() => changeAsAdmin('set_pharmacy_phone', { pharmacy: id.data, new_phone: phone }));
}
