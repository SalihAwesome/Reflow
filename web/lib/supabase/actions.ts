'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { caregiverHref } from '../caregiver/routes';
import { isShellLanguage } from '../shell/routes';
import { clearSession, revokeSession, supabaseSessionCookie } from './session';

async function endSession() {
  const store = await cookies();
  const token = store.get(supabaseSessionCookie)?.value;
  if (token) await revokeSession(token);
  clearSession(store);
}

export async function signOut(lang: string) {
  await endSession();
  redirect(isShellLanguage(lang) ? '/' + lang : '/en');
}

// An invitation waits on the caregiver page, so the next account signs in there.
export async function switchCaregiverAccount(lang: string) {
  await endSession();
  redirect(caregiverHref(isShellLanguage(lang) ? lang : 'en'));
}
