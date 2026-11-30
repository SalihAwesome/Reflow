'use server';

import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { z } from 'zod';
import { signInWithDemoAccount } from '../clock/demo-account';
import { signInToDemo } from '../clock/server';
import { languageCookie, languageCookieOptions } from '../shell/language-preference';
import { isShellLanguage, screenHref } from '../shell/routes';
import { requestSupabaseAsService } from '../supabase/session';
import type { ProfileInput } from './model';
import { saveOnboarding } from './server';

const signUpFields = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().max(254).pipe(z.email()),
  password: z.string().min(8),
});
const authUser = z.object({ id: z.uuid() });
const authError = z.object({
  error_code: z.string().optional(), code: z.union([z.string(), z.number()]).optional(),
  msg: z.string().optional(), message: z.string().optional(),
});

export type SignUpResult =
  | { kind: 'invalid'; fields: (keyof z.infer<typeof signUpFields>)[]; weakPassword?: true }
  | { kind: 'email-exists' | 'unavailable' | 'sign-in' };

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

export async function signInDemoPatient(lang: string) {
  if (!isShellLanguage(lang)) return 'onboarding.signInError';
  try {
    if (!await signInWithDemoAccount('patient')) return 'onboarding.signInError';
  } catch {
    return 'onboarding.loadError';
  }
  redirect(screenHref('profile', lang));
}

export async function signUpPatient(lang: string, _previous: SignUpResult | null, form: FormData): Promise<SignUpResult> {
  if (!isShellLanguage(lang)) return { kind: 'unavailable' };
  const parsed = signUpFields.safeParse({ name: form.get('name'), email: form.get('email'), password: form.get('password') });
  if (!parsed.success) {
    const fields = z.flattenError(parsed.error).fieldErrors;
    return { kind: 'invalid', fields: signUpFields.keyof().options.filter((field) => fields[field]) };
  }
  const { name, email, password } = parsed.data;

  let id: string;
  try {
    const response = await requestSupabaseAsService('/auth/v1/admin/users', {
      email, password, email_confirm: true, app_metadata: { fake: true }, user_metadata: { fake: true },
    });
    if (!response.ok) {
      const error = authError.safeParse(await response.json().catch(() => null));
      if (error.success) {
        const code = error.data.error_code ?? error.data.code;
        const message = error.data.msg ?? error.data.message ?? '';
        if (code === 'email_exists' || code === 'user_already_exists' || /already (?:been registered|exists)/i.test(message)) {
          return { kind: 'email-exists' };
        }
        if (code === 'weak_password') return { kind: 'invalid', fields: ['password'], weakPassword: true };
      }
      return { kind: 'unavailable' };
    }
    ({ id } = authUser.parse(await response.json()));
  } catch {
    return { kind: 'unavailable' };
  }

  try {
    const response = await requestSupabaseAsService('/rest/v1/app_users', {
      id, role: 'patient', display_name: name, fake: true,
    });
    if (!response.ok) throw new Error('Patient account insert failed');
  } catch {
    const rollback = await requestSupabaseAsService(`/auth/v1/admin/users/${id}`, null, 'DELETE').catch(() => null);
    if (!rollback?.ok && rollback?.status !== 404) console.error('Patient sign-up rollback failed', id);
    return { kind: 'unavailable' };
  }

  const credentials = new FormData();
  credentials.set('email', email);
  credentials.set('password', password);
  try {
    if (!await signInToDemo(credentials, 'patient')) return { kind: 'sign-in' };
  } catch {
    return { kind: 'sign-in' };
  }
  redirect(screenHref('profile', lang));
}
