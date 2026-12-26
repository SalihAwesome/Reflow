'use server';

import { revalidatePath } from 'next/cache';
import { changeAccess, type AccessResult } from './access';

export type { AccessResult } from './access';

async function shown(input: unknown) {
  const result = await changeAccess(input);
  if (result.kind === 'saved') revalidatePath('/[lang]/console/access', 'page');
  return result;
}

export async function decideRequest(request: string, _previous: AccessResult | null, form: FormData): Promise<AccessResult> {
  const decision = form.get('decision');
  if (decision !== 'approve' && decision !== 'reject') return { kind: 'invalid' };
  return shown({ kind: decision, request, pharmacy: form.get('pharmacy') });
}

export async function savePharmacyPhone(pharmacy: string, _previous: AccessResult | null, form: FormData): Promise<AccessResult> {
  return shown({ kind: 'phone', pharmacy, phone: form.get('phone') });
}
