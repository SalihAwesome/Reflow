'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { isShellLanguage, publicHref } from '../shell/routes';
import { clientAddress } from './attempts';
import {
  accountFields, changeForgottenPassword, createAccount, sendResetLink,
  type AccountField, type NewAccountResult, type PasswordChange, type ResetMailResult,
} from './register';
import { landingHref, parseDestination, signInHref } from './roles';
import { isDemoRole, signInWithDemoAccount, signInWithPassword, type SignInFailure } from './server';

// A new object for every attempt, so that a repeated failure still moves focus to the message.
export type SignInResult = { kind: SignInFailure };
export type SignUpField = AccountField;
export type SignUpResult = Exclude<NewAccountResult, { kind: 'created' }> | { kind: 'sign-in' };
export type ResetRequestResult = ResetMailResult;
export type ResetResult = { kind: Exclude<PasswordChange, 'changed'> };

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

export async function signUp(lang: string, next: string | undefined, _previous: SignUpResult | null, form: FormData): Promise<SignUpResult> {
  if (!isShellLanguage(lang)) return { kind: 'unavailable' };
  const fields = Object.fromEntries(['role', ...accountFields].map((field) => [field, form.get(field)]));
  const account = await createAccount(fields, clientAddress(await headers()));
  if (account.kind !== 'created') return account;

  const session = await signInWithPassword(account.email, account.password, true);
  if (session.kind !== 'signed-in') return { kind: 'sign-in' };
  redirect(account.role === 'patient' ? publicHref('/profile', lang) : landingHref(session.role, parseDestination(next), lang));
}

export async function requestPasswordReset(lang: string, _previous: ResetRequestResult | null, form: FormData): Promise<ResetRequestResult> {
  if (!isShellLanguage(lang)) return { kind: 'unavailable' };
  return sendResetLink(lang, form.get('email'), clientAddress(await headers()));
}

export async function resetPassword(lang: string, token: string, _previous: ResetResult | null, form: FormData): Promise<ResetResult> {
  if (!isShellLanguage(lang)) return { kind: 'unavailable' };
  const result = await changeForgottenPassword(token, form.get('password'));
  if (result !== 'changed') return { kind: result };
  redirect(signInHref(lang, undefined, 'password-changed'));
}
