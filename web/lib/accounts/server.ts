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
export type SignInFailure = 'wrong-credentials' | 'too-many-attempts' | 'unavailable';
export type PasswordSignIn = { kind: 'signed-in'; role: Role } | { kind: SignInFailure };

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

// Pages call this when their own data did not load. During an outage it returns, so the page can say so.
export async function requireRole(lang: ShellLanguage, destination: DestinationId) {
  const account = await readAccount().catch(() => 'unavailable' as const);
  if (account === 'unavailable') return;
  if (!account) redirect(signInHref(lang, destination));
  if (!canOpen(account.role, destination)) redirect(homeHref(account.role, lang));
}

export async function signInWithPassword(email: unknown, password: unknown, keep: boolean): Promise<PasswordSignIn> {
  const credentials = credentialsSchema.safeParse({ email, password });
  if (!credentials.success) return { kind: 'wrong-credentials' };
  try {
    const response = await requestSupabase('/auth/v1/token?grant_type=password', credentials.data);
    if (response.status === 400 || response.status === 401) return { kind: 'wrong-credentials' };
    if (response.status === 429) return { kind: 'too-many-attempts' };
    if (!response.ok) return { kind: 'unavailable' };
    const session = sessionSchema.parse(await response.json());
    const account = await accountOf(session.access_token);
    if (!account) {
      await revokeSession(session.access_token);
      return { kind: 'unavailable' };
    }
    writeSession(await cookies(), session, keep);
    return { kind: 'signed-in', role: account.role };
  } catch {
    return { kind: 'unavailable' };
  }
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
