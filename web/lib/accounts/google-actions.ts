'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { isShellLanguage, publicHref, type ShellLanguage } from '../shell/routes';
import { requestSupabase, revokeSession, sessionSchema, writeSession, type Session } from '../supabase/session';
import { confirmGoogle, finishGoogle, replaceGooglePassword } from './google';
import { clearPending, readPending } from './google-cookies';
import { accountFields, type AccountField } from './register';
import { landingHref, signInHref } from './roles';

export type FinishResult = { kind: 'invalid'; fields: AccountField[] } | { kind: 'expired' | 'unavailable' };
export type ConfirmResult = { kind: 'wrong-credentials' | 'too-many-attempts' | 'invalid' | 'weak-password' | 'same-password' | 'expired' | 'unavailable' };

// The normal session starts only here, once nothing is left to ask.
async function open(session: Session) {
  writeSession(await cookies(), session, true);
  await clearPending();
}

async function renewAndOpen(refreshToken: string, lang: ShellLanguage) {
  const response = await requestSupabase('/auth/v1/token?grant_type=refresh_token', { refresh_token: refreshToken }).catch(() => null);
  const session = response?.ok ? sessionSchema.safeParse(await response.json()).data : undefined;
  if (session) return open(session);
  await clearPending();
  redirect(signInHref(lang));
}

export async function finishGoogleSignIn(lang: string, _previous: FinishResult | null, form: FormData): Promise<FinishResult> {
  const pending = await readPending();
  if (!isShellLanguage(lang) || !pending) return { kind: 'expired' };
  const fields = Object.fromEntries(['role', ...accountFields].map((field) => [field, form.get(field)]));
  const result = await finishGoogle(pending.access_token, fields).catch(() => ({ kind: 'unavailable' as const }));
  if (!result) return { kind: 'expired' };
  if (result.kind === 'requested') {
    await revokeSession(pending.access_token);
    await clearPending();
    // A changed cookie makes Next draw this page again, so the confirmation has an address of its own.
    redirect(publicHref('/google', lang) + '?step=requested');
  }
  if (result.kind !== 'saved') return result;
  await renewAndOpen(pending.refresh_token, lang);
  redirect(result.role === 'patient' ? publicHref('/profile', lang) : landingHref(result.role, pending.next, lang));
}

export async function confirmGoogleSignIn(lang: string, _previous: ConfirmResult | null, form: FormData): Promise<ConfirmResult> {
  const pending = await readPending();
  if (!isShellLanguage(lang) || !pending) return { kind: 'expired' };
  const password = form.get('password');
  const result = await confirmGoogle(pending.access_token, typeof password === 'string' ? password : '')
    .catch(() => ({ kind: 'unavailable' as const }));
  if (!result) return { kind: 'expired' };
  if (result.kind !== 'saved') return result;
  await renewAndOpen(pending.refresh_token, lang);
  redirect(landingHref(result.role, pending.next, lang));
}

export async function replaceGoogleSignIn(lang: string, _previous: ConfirmResult | null, form: FormData): Promise<ConfirmResult> {
  const pending = await readPending();
  if (!isShellLanguage(lang) || !pending) return { kind: 'expired' };
  const password = form.get('newPassword');
  const result = await replaceGooglePassword(pending.access_token, typeof password === 'string' ? password : '')
    .catch(() => ({ kind: 'unavailable' as const }));
  if (!result) return { kind: 'expired' };
  if (result.kind !== 'signed-in') return result;
  await open(result.session);
  redirect(landingHref(result.role, pending.next, lang));
}

export async function cancelGoogleSignIn(lang: string) {
  const pending = await readPending();
  if (pending) await revokeSession(pending.access_token);
  await clearPending();
  redirect(signInHref(isShellLanguage(lang) ? lang : 'en'));
}
