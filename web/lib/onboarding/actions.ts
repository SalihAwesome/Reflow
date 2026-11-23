'use server';

import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { signInToDemo } from '../clock/server';
import { languageCookie, languageCookieOptions } from '../shell/language-preference';
import { isShellLanguage, screenHref } from '../shell/routes';
import type { ProfileInput } from './model';
import { saveOnboarding } from './server';

export async function savePatientProfile(input: ProfileInput) {
  const result = await saveOnboarding(input);
  if (result.kind === 'saved') {
    (await cookies()).set(languageCookie, result.patient.language, languageCookieOptions);
  }
  return result;
}

export async function signInPatient(lang: string, _previous: string | null, form: FormData) {
  if (!isShellLanguage(lang)) return 'onboarding.signInError';
  try {
    if (!await signInToDemo(form, 'patient')) return 'onboarding.signInError';
  } catch {
    return 'onboarding.loadError';
  }
  redirect(screenHref('profile', lang));
}
