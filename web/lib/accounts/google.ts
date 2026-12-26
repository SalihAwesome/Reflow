import 'server-only';

import { headers } from 'next/headers';
import { z } from 'zod';
import {
  requestSupabase, requestSupabaseAsService, revokeSession, sessionSchema, type Session,
} from '../supabase/session';
import { accountLogin } from './login';
import { accountPassword, setPassword } from './password';
import { addRole, parseRole, type Invalid } from './register';
import type { Role } from './roles';
import { accountDetails, accountOf, openSession, type SignInFailure } from './server';

export const googleClientId = () => process.env.REFLOW_GOOGLE_CLIENT_ID?.trim() || null;

// Google refuses to sign anyone in inside another app's web view, so the button stays away there.
export async function googleOffered() {
  return googleClientId() !== null && !(await headers()).get('user-agent')?.includes('; wv)');
}

const stateSchema = z.enum(['ready', 'new', 'confirm', 'waiting']);
const googleSession = sessionSchema.extend({
  user: z.object({ email: z.string(), user_metadata: z.object({ full_name: z.string().optional(), name: z.string().optional() }).optional() }),
});

export type GoogleArrival =
  | { kind: 'signed-in'; session: Session; role: Role }
  | { kind: 'new'; session: Session; name: string; email: string }
  | { kind: 'confirm'; session: Session; email: string }
  | { kind: 'waiting' }
  | { kind: 'unavailable' };

// null when the session ended.
export async function googleState(token: string) {
  const response = await requestSupabase('/rest/v1/rpc/google_state', {}, token);
  if (response.status === 401) return null;
  if (!response.ok) throw new Error('Google state failed');
  return stateSchema.parse(await response.json());
}

async function signedInRole(token: string) {
  const account = await accountOf(token);
  if (!account) throw new Error('No account');
  return account.role;
}

async function linkGoogle(id: string) {
  return (await requestSupabaseAsService('/rest/v1/rpc/confirm_google_link', { account: id })).ok;
}

// Also removes the caregivers, phones and browsers that somebody else may have added.
async function claimAccount(id: string) {
  return (await requestSupabaseAsService('/rest/v1/rpc/claim_google_account', { account: id })).ok;
}

async function arrive(response: Response): Promise<GoogleArrival> {
  if (!response.ok) return { kind: 'unavailable' };
  const { user, ...session } = googleSession.parse(await response.json());
  const state = await googleState(session.access_token);
  if (state === 'ready') return { kind: 'signed-in', session, role: await signedInRole(session.access_token) };
  if (state === 'new') {
    return { kind: 'new', session, email: user.email, name: (user.user_metadata?.full_name ?? user.user_metadata?.name ?? '').slice(0, 120) };
  }
  if (state === 'confirm') return { kind: 'confirm', session, email: user.email };
  await revokeSession(session.access_token);
  return { kind: state ? 'waiting' : 'unavailable' };
}

async function signInAt(grant: 'id_token' | 'pkce', body: object) {
  if (!googleClientId()) return { kind: 'unavailable' as const };
  try {
    return await arrive(await requestSupabase('/auth/v1/token?grant_type=' + grant, body));
  } catch {
    return { kind: 'unavailable' as const };
  }
}

// The app has a Google ID token, the website has the code that came back from Google.
export const googleTokenSignIn = (idToken: string, nonce: string) => signInAt('id_token', { provider: 'google', id_token: idToken, nonce });
export const googleCodeSignIn = (code: string, verifier: string) => signInAt('pkce', { auth_code: code, code_verifier: verifier });

// The three steps below need a session that came from Google, so that a password alone never reaches them.
async function openStep(token: string) {
  const state = await googleState(token);
  const login = state && await accountLogin(token);
  return state && login ? { state, login } : null;
}

export async function finishGoogle(token: string, input: unknown):
  Promise<Invalid | { kind: 'saved'; role: Role } | { kind: 'requested' } | { kind: 'unavailable' } | null> {
  const step = await openStep(token);
  if (!step) return null;
  const { state, login } = step;
  if (!login.google) return { kind: 'unavailable' };
  if (state === 'ready') return { kind: 'saved', role: await signedInRole(token) };
  if (state === 'waiting') return { kind: 'requested' };
  if (state !== 'new') return { kind: 'unavailable' };
  const account = parseRole(input);
  if ('kind' in account) return account;

  // A login without a role but with a password: someone chose that password without proving the email, so it goes.
  if (login.password) {
    const dropped = await requestSupabaseAsService('/rest/v1/rpc/drop_unproven_password', { account: login.id });
    if (!dropped.ok || await dropped.json() !== true) return { kind: 'unavailable' };
  }
  // Every time, because an earlier try can have dropped the password without reaching the sessions.
  if (!(await requestSupabase('/auth/v1/logout?scope=others', {}, token)).ok) return { kind: 'unavailable' };
  // A second request can find the row of the first one, so the state decides after a refusal.
  if (!await addRole(login.id, account)) {
    const now = await googleState(token);
    if (now === 'ready') return { kind: 'saved', role: await signedInRole(token) };
    return { kind: now === 'waiting' ? 'requested' : 'unavailable' };
  }
  // So that a password from a reset mail does not bring up the question later. Missing it only asks once.
  await linkGoogle(login.id).catch(() => false);
  return account.role === 'pharmacist' ? { kind: 'requested' } : { kind: 'saved', role: account.role };
}

export async function confirmGoogle(token: string, password: string):
  Promise<{ kind: 'saved'; role: Role } | { kind: Exclude<SignInFailure, 'waiting'> } | null> {
  const step = await openStep(token);
  if (!step) return null;
  if (!step.login.google) return { kind: 'unavailable' };
  if (step.state === 'ready') return { kind: 'saved', role: await signedInRole(token) };
  if (step.state !== 'confirm') return { kind: 'unavailable' };
  const account = await accountDetails(token);
  if (!account) return null;
  const proof = await openSession(account.email, password);
  if (typeof proof === 'string') return { kind: proof };
  const owner = await accountDetails(proof.access_token);
  await revokeSession(proof.access_token);
  if (owner?.id !== account.id || !await linkGoogle(account.id)) return { kind: 'unavailable' };
  return { kind: 'saved', role: account.role };
}

export async function replaceGooglePassword(token: string, input: string):
  Promise<{ kind: 'signed-in'; session: Session; role: Role } | { kind: 'invalid' | 'weak-password' | 'same-password' | 'unavailable' } | null> {
  const step = await openStep(token);
  if (!step) return null;
  if (!step.login.google || step.state !== 'confirm') return { kind: 'unavailable' };
  const password = accountPassword.safeParse(input);
  if (!password.success) return { kind: 'invalid' };
  const account = await accountDetails(token);
  if (!account) return null;
  const changed = await setPassword(token, password.data);
  if (changed === 'expired') return null;
  if (changed !== 'changed') return { kind: changed };
  const session = await openSession(account.email, password.data);
  if (typeof session === 'string') return { kind: 'unavailable' };
  // The link comes last: while other sessions may live, the question stays open.
  const ended = await requestSupabase('/auth/v1/logout?scope=others', {}, session.access_token);
  if (!ended.ok || !await claimAccount(account.id)) return { kind: 'unavailable' };
  return { kind: 'signed-in', session, role: account.role };
}
