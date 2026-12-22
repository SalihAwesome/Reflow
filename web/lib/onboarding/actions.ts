'use server';

import { cookies } from 'next/headers';
import { languageCookie, languageCookieOptions } from '../shell/language-preference';
import type { ProfileInput } from './model';
import { saveOnboarding } from './server';

export async function savePatientProfile(input: ProfileInput) {
  const result = await saveOnboarding(input);
  if (result.kind === 'saved') {
    (await cookies()).set(languageCookie, result.patient.language, languageCookieOptions);
  }
  return result;
}
