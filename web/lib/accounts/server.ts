import 'server-only';

import { cache } from 'react';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { clockAccountSchema } from '../clock/types';
import type { ShellLanguage } from '../shell/routes';
import { readSupabaseAccessToken, requestSupabase, revokeSession, sessionSchema, writeSession } from '../supabase/session';
import { canOpen, homeHref, signInHref, type DestinationId, type Role } from './roles';

const credentialsSchema = z.object({ email: z.email(), password: z.string().min(1) });

const demoEmails = {
  patient: 'patient@reflow.test',
  caregiver: 'caregiver@reflow.test',
  pharmacist: 'pharmacist@reflow.test',
} as const;

export type DemoRole = keyof typeof demoEmails;
export type SignInFailure = 'wrong-credentials' | 'too-many-attempts' | 'waiting' | 'unavailable';
export type PasswordSignIn = { kind: 'signed-in'; role: Role } | { kind: SignInFailure };

const accountSchema = z.object({
  id: z.uuid(), role: z.enum(['patient', 'caregiver', 'pharmacist', 'admin']), name: z.string(), email: z.string().nullable(), demo: z.boolean(),
});
export type Account = z.infer<typeof accountSchema>;

async function accountOf(accessToken: string) {
  const response = await requestSupabase('/rest/v1/rpc/clock_account', {}, accessToken);
  if (response.status === 401) return null;
  if (!response.ok) throw new Error('Account lookup failed');
  return clockAccountSchema.parse(await response.json());
}

export const readAccount = cache(async () => {
  const token = await readSupabaseAccessToken();
  return token ? accountOf(token) : null;
});

export async function accountDetails(accessToken: string) {
  const response = await requestSupabase('/rest/v1/rpc/my_account', {}, accessToken);
  if (response.status === 401) return null;
  if (!response.ok) throw new Error('Account details failed');
  return accountSchema.nullable().parse(await response.json());
}

export async function readAccountDetails() {
  const token = await readSupabaseAccessToken();
  return token ? accountDetails(token) : null;
}

// Pages call this when their own data did not load. During an outage it returns, so the page can say so.
export async function requireRole(lang: ShellLanguage, destination: DestinationId) {
  const account = await readAccount().catch(() => 'unavailable' as const);
  if (account === 'unavailable') return;
  if (!account) redirect(signInHref(lang, destination));
  if (!canOpen(account.role, destination)) redirect(homeHref(account.role, lang));
}

export async function openSession(email: unknown, password: unknown) {
  const credentials = credentialsSchema.safeParse({ email, password });
  if (!credentials.success) return 'wrong-credentials';
  const response = await requestSupabase('/auth/v1/token?grant_type=password', credentials.data);
  if (response.status === 400 || response.status === 401) return 'wrong-credentials';
  if (response.status === 429) return 'too-many-attempts';
  return response.ok ? sessionSchema.parse(await response.json()) : 'unavailable';
}

// A pharmacist who waits for approval has a login and no role yet.
async function withoutRole(accessToken: string): Promise<PasswordSignIn> {
  const response = await requestSupabase('/rest/v1/rpc/pharmacist_request_waiting', {}, accessToken).catch(() => null);
  const waiting = response?.ok && await response.json() === true;
  await revokeSession(accessToken);
  return { kind: waiting ? 'waiting' : 'unavailable' };
}

export async function signInWithPassword(email: unknown, password: unknown, keep: boolean): Promise<PasswordSignIn> {
  try {
    const session = await openSession(email, password);
    if (typeof session === 'string') return { kind: session };
    const account = await accountOf(session.access_token);
    if (!account) return await withoutRole(session.access_token);
    writeSession(await cookies(), session, keep);
    return { kind: 'signed-in', role: account.role };
  } catch {
    return { kind: 'unavailable' };
  }
}

// The mail with the link needs an email provider. The address comes from a setting and never from the request,
// because a visitor chooses the Host header.
export function passwordResetOrigin() {
  const origin = process.env.REFLOW_PASSWORD_RESET_ORIGIN;
  return origin && URL.canParse(origin) ? new URL(origin).origin : null;
}

export function demoSignInEnabled() {
  return Boolean(process.env.REFLOW_DEMO_PASSWORD);
}

export function isDemoRole(value: unknown): value is DemoRole {
  return typeof value === 'string' && Object.hasOwn(demoEmails, value);
}

export async function signInWithDemoAccount(role: DemoRole): Promise<PasswordSignIn> {
  const password = process.env.REFLOW_DEMO_PASSWORD;
  return password ? signInWithPassword(demoEmails[role], password, true) : { kind: 'unavailable' };
}
