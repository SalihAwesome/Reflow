'use server';

import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { signInWithDemoAccount } from '../clock/demo-account';
import { signInToDemo } from '../clock/server';
import { isShellLanguage } from '../shell/routes';
import { commitApproval, saveReview, startRedFlagDraft } from './server';
import type { ReviewResult } from './model';
import { reviewHref } from './routes';

export async function signInPharmacist(lang: string, _error: string | null, form: FormData) {
  if (!isShellLanguage(lang)) return 'review.signInError';
  try {
    if (!await signInToDemo(form, 'pharmacist')) return 'review.signInError';
  } catch {
    return 'review.unavailable';
  }
  redirect(reviewHref(lang));
}

export async function signInDemoPharmacist(lang: string) {
  if (!isShellLanguage(lang)) return 'review.signInError';
  try {
    if (!await signInWithDemoAccount('pharmacist')) return 'review.signInError';
  } catch {
    return 'review.unavailable';
  }
  redirect(reviewHref(lang));
}

// The router gets the new case data and keeps the page, its open card and its scroll position.
async function shown(result: Promise<ReviewResult>) {
  const { kind } = await result;
  if (kind !== 'blocked' && kind !== 'unavailable') refresh();
  return result;
}

export async function editReview(input: unknown) {
  return shown(saveReview(input));
}

export async function approveReview(input: unknown) {
  return shown(commitApproval(input));
}

export async function reviewRedFlags(input: unknown) {
  return shown(startRedFlagDraft(input));
}
