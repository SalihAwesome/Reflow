import 'server-only';

import { z } from 'zod';
import { publicHref, type ShellLanguage } from '../shell/routes';
import { requestSupabase, requestSupabaseAsService, revokeSession } from '../supabase/session';
import { takeAttempt } from './attempts';
import { accountPassword, authErrorCode, setPassword } from './password';
import { signUpRoles } from './roles';
import { accountDetails, passwordResetOrigin } from './server';

const emailField = z.string().trim().max(254).pipe(z.email());
const shortText = z.string().trim().min(1).max(120);
const member = { role: z.enum(['patient', 'caregiver']), name: shortText };
const staff = { role: z.literal('pharmacist'), name: shortText, workplace: shortText, licence: shortText };
const login = { email: emailField, password: accountPassword };
const roleSchema = z.discriminatedUnion('role', [z.object(member), z.object(staff)]);
const signUpSchema = z.discriminatedUnion('role', [z.object({ ...member, ...login }), z.object({ ...staff, ...login })]);
export const accountFields = ['name', 'email', 'workplace', 'licence', 'password'] as const;
export type AccountField = (typeof accountFields)[number];
export type AccountRole = z.infer<typeof roleSchema>;

export type Invalid = { kind: 'invalid'; fields: AccountField[]; weakPassword?: true };
export type NewAccountResult =
  | Invalid
  | { kind: 'email-exists' | 'too-many-attempts' | 'unavailable' | 'requested' }
  | { kind: 'created'; role: 'patient' | 'caregiver'; email: string; password: string };
export type ResetMailResult = { kind: 'sent' | 'invalid' | 'too-many-attempts' | 'unavailable' };
export type PasswordChange = 'changed' | 'short' | 'weak-password' | 'same-password' | 'expired' | 'demo' | 'unavailable';

function invalid(error: z.ZodError): Invalid {
  const wrong = new Set(error.issues.map(({ path }) => path[0]));
  return { kind: 'invalid', fields: accountFields.filter((field) => wrong.has(field)) };
}

export function parseRole(input: unknown): AccountRole | Invalid {
  const parsed = roleSchema.safeParse(input);
  return parsed.success ? parsed.data : invalid(parsed.error);
}

// The role comes from a fixed list. A pharmacist gets a request that an admin approves, and no role.
export async function addRole(id: string, account: AccountRole) {
  try {
    const response = account.role === 'pharmacist'
      ? await requestSupabaseAsService('/rest/v1/rpc/request_pharmacist_access', {
        account: id, name: account.name, workplace: account.workplace, licence: account.licence,
      })
      : await requestSupabaseAsService('/rest/v1/app_users', { id, role: account.role, display_name: account.name, fake: true });
    return response.ok;
  } catch {
    return false;
  }
}

async function createLogin(email: string, password: string) {
  try {
    const response = await requestSupabaseAsService('/auth/v1/admin/users', {
      email, password, email_confirm: true, app_metadata: { fake: true }, user_metadata: { fake: true },
    });
    if (response.ok) return { kind: 'login' as const, id: z.object({ id: z.uuid() }).parse(await response.json()).id };
    const code = await authErrorCode(response);
    if (code === 'email_exists') return { kind: 'email-exists' as const };
    return code === 'weak_password'
      ? { kind: 'invalid' as const, fields: ['password' as const], weakPassword: true as const }
      : { kind: 'unavailable' as const };
  } catch {
    return { kind: 'unavailable' as const };
  }
}

export async function createAccount(input: Record<string, unknown>, address: string): Promise<NewAccountResult> {
  if (!signUpRoles.some((role) => role === input.role)) return { kind: 'unavailable' };
  const parsed = signUpSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const account = parsed.data;
  const attempt = await takeAttempt('sign-up', account.email, address);
  if (attempt !== 'allowed') return { kind: attempt };
  const created = await createLogin(account.email, account.password);
  if (created.kind !== 'login') return created;

  if (!await addRole(created.id, account)) {
    const rollback = await requestSupabaseAsService(`/auth/v1/admin/users/${created.id}`, null, 'DELETE').catch(() => null);
    if (!rollback?.ok && rollback?.status !== 404) console.error('Sign-up rollback failed', created.id);
    return { kind: 'unavailable' };
  }
  if (account.role === 'pharmacist') return { kind: 'requested' };
  return { kind: 'created', role: account.role, email: account.email, password: account.password };
}

export async function sendResetLink(lang: ShellLanguage, input: unknown, address: string): Promise<ResetMailResult> {
  const origin = passwordResetOrigin();
  if (!origin) return { kind: 'unavailable' };
  const email = emailField.safeParse(input);
  if (!email.success) return { kind: 'invalid' };
  const attempt = await takeAttempt('reset', email.data, address);
  if (attempt !== 'allowed') return { kind: attempt };
  const target = new URL(publicHref('/reset-password', lang), origin);
  try {
    const response = await requestSupabase('/auth/v1/recover?' + new URLSearchParams({ redirect_to: target.href }), { email: email.data });
    if (!response.ok) console.error('Reset mail refused', response.status);
    // Supabase slows down only the mails to an email that has an account, and it sent one a moment ago. Saying so would tell who has one.
    return { kind: response.ok || response.status === 429 ? 'sent' : 'unavailable' };
  } catch {
    return { kind: 'unavailable' };
  }
}

// `token` comes from the link in the mail. The session ends once the password is changed.
export async function changeForgottenPassword(token: string, input: unknown): Promise<PasswordChange> {
  const password = accountPassword.safeParse(input);
  if (!password.success) return 'short';
  try {
    // A pharmacist who waits for approval has no account row yet, so only Supabase can say that a link is dead.
    if ((await accountDetails(token))?.demo) return 'demo';
    const result = await setPassword(token, password.data);
    if (result !== 'changed') return result;
  } catch {
    return 'unavailable';
  }
  await revokeSession(token);
  return 'changed';
}
