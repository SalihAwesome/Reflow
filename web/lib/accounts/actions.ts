'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { isShellLanguage, publicHref } from '../shell/routes';
import { requestSupabase, requestSupabaseAsService, revokeSession } from '../supabase/session';
import { landingHref, parseDestination, signInHref, signUpRoles } from './roles';
import {
  accountDetails, isDemoRole, passwordResetOrigin, signInWithDemoAccount, signInWithPassword, type SignInFailure,
} from './server';
import { accountPassword, authErrorCode, setPassword } from './password';

const emailField = z.string().trim().max(254).pipe(z.email());
const shortText = z.string().trim().min(1).max(120);
const login = { name: shortText, email: emailField, password: accountPassword };
const signUpSchema = z.discriminatedUnion('role', [
  z.object({ role: z.enum(['patient', 'caregiver']), ...login }),
  z.object({ role: z.literal('pharmacist'), ...login, workplace: shortText, licence: shortText }),
]);
const signUpFields = ['name', 'email', 'workplace', 'licence', 'password'] as const;
export type SignUpField = (typeof signUpFields)[number];
const authUser = z.object({ id: z.uuid() });

// A new object for every attempt, so that a repeated failure still moves focus to the message.
export type SignInResult = { kind: SignInFailure };
export type SignUpResult =
  | { kind: 'invalid'; fields: SignUpField[]; weakPassword?: true }
  | { kind: 'email-exists' | 'unavailable' | 'sign-in' | 'requested' };
export type ResetRequestResult = { kind: 'sent' | 'invalid' | 'too-many-attempts' | 'unavailable' };
export type ResetResult = { kind: 'short' | 'weak-password' | 'same-password' | 'expired' | 'demo' | 'unavailable' };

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

async function createLogin(email: string, password: string): Promise<SignUpResult | { kind: 'created'; id: string }> {
  try {
    const response = await requestSupabaseAsService('/auth/v1/admin/users', {
      email, password, email_confirm: true, app_metadata: { fake: true }, user_metadata: { fake: true },
    });
    if (response.ok) return { kind: 'created', id: authUser.parse(await response.json()).id };
    const code = await authErrorCode(response);
    if (code === 'email_exists') return { kind: 'email-exists' };
    return code === 'weak_password' ? { kind: 'invalid', fields: ['password'], weakPassword: true } : { kind: 'unavailable' };
  } catch {
    return { kind: 'unavailable' };
  }
}

// The role comes from a fixed list. A pharmacist gets a request that an admin approves, and no role.
export async function signUp(lang: string, next: string | undefined, _previous: SignUpResult | null, form: FormData): Promise<SignUpResult> {
  const role = form.get('role');
  if (!isShellLanguage(lang) || !signUpRoles.some((allowed) => allowed === role)) return { kind: 'unavailable' };
  const parsed = signUpSchema.safeParse({ role, ...Object.fromEntries(signUpFields.map((field) => [field, form.get(field)])) });
  if (!parsed.success) {
    const wrong = new Set(parsed.error.issues.map(({ path }) => path[0]));
    return { kind: 'invalid', fields: signUpFields.filter((field) => wrong.has(field)) };
  }
  const account = parsed.data;
  const created = await createLogin(account.email, account.password);
  if (created.kind !== 'created') return created;

  try {
    const response = account.role === 'pharmacist'
      ? await requestSupabaseAsService('/rest/v1/rpc/request_pharmacist_access', {
        account: created.id, name: account.name, workplace: account.workplace, licence: account.licence,
      })
      : await requestSupabaseAsService('/rest/v1/app_users', {
        id: created.id, role: account.role, display_name: account.name, fake: true,
      });
    if (!response.ok) throw new Error('Account insert failed');
  } catch {
    const rollback = await requestSupabaseAsService(`/auth/v1/admin/users/${created.id}`, null, 'DELETE').catch(() => null);
    if (!rollback?.ok && rollback?.status !== 404) console.error('Sign-up rollback failed', created.id);
    return { kind: 'unavailable' };
  }
  if (account.role === 'pharmacist') return { kind: 'requested' };

  const session = await signInWithPassword(account.email, account.password, true);
  if (session.kind !== 'signed-in') return { kind: 'sign-in' };
  redirect(account.role === 'patient' ? publicHref('/profile', lang) : landingHref(session.role, parseDestination(next), lang));
}

export async function requestPasswordReset(lang: string, _previous: ResetRequestResult | null, form: FormData): Promise<ResetRequestResult> {
  const origin = passwordResetOrigin();
  if (!isShellLanguage(lang) || !origin) return { kind: 'unavailable' };
  const email = emailField.safeParse(form.get('email'));
  if (!email.success) return { kind: 'invalid' };
  const target = new URL(publicHref('/reset-password', lang), origin);
  try {
    const response = await requestSupabase('/auth/v1/recover?' + new URLSearchParams({ redirect_to: target.href }), { email: email.data });
    if (response.status === 429) return { kind: 'too-many-attempts' };
    return { kind: response.ok ? 'sent' : 'unavailable' };
  } catch {
    return { kind: 'unavailable' };
  }
}

export async function resetPassword(lang: string, token: string, _previous: ResetResult | null, form: FormData): Promise<ResetResult> {
  if (!isShellLanguage(lang)) return { kind: 'unavailable' };
  const password = accountPassword.safeParse(form.get('password'));
  if (!password.success) return { kind: 'short' };
  try {
    // A pharmacist who waits for approval has no account row yet, so only Supabase can say that a link is dead.
    if ((await accountDetails(token))?.demo) return { kind: 'demo' };
    const result = await setPassword(token, password.data);
    if (result !== 'changed') return { kind: result };
  } catch {
    return { kind: 'unavailable' };
  }
  await revokeSession(token);
  redirect(signInHref(lang, undefined, 'password-changed'));
}
