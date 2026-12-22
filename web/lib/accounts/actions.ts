'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { isShellLanguage, screenHref } from '../shell/routes';
import { requestSupabaseAsService } from '../supabase/session';
import { landingHref, parseDestination } from './roles';
import { isDemoRole, signInWithDemoAccount, signInWithPassword, type SignInFailure } from './server';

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

// A new object for every attempt, so that a repeated failure still moves focus to the message.
export type SignInResult = { kind: SignInFailure };
export type SignUpResult =
  | { kind: 'invalid'; fields: (keyof z.infer<typeof signUpFields>)[]; weakPassword?: true }
  | { kind: 'email-exists' | 'unavailable' | 'sign-in' };

export async function signIn(lang: string, next: string | undefined, _previous: SignInResult | null, form: FormData): Promise<SignInResult> {
  if (!isShellLanguage(lang)) return { kind: 'unavailable' };
  const result = await signInWithPassword(form.get('email'), form.get('password'), form.get('keep') === 'on');
  if (result.kind !== 'signed-in') return result;
  redirect(landingHref(result.role, parseDestination(next), lang));
}

export async function signInDemo(lang: string, next: string | undefined, _previous: SignInResult | null, form: FormData): Promise<SignInResult> {
  const role = form.get('role');
  if (!isShellLanguage(lang) || !isDemoRole(role)) return { kind: 'unavailable' };
  const result = await signInWithDemoAccount(role);
  if (result.kind !== 'signed-in') return result;
  redirect(landingHref(result.role, parseDestination(next), lang));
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

  const session = await signInWithPassword(email, password, true);
  if (session.kind !== 'signed-in') return { kind: 'sign-in' };
  redirect(screenHref('profile', lang));
}
