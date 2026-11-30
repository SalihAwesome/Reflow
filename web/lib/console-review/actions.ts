'use server';

import { redirect } from 'next/navigation';
import { signInWithDemoAccount } from '../clock/demo-account';
import { signInToDemo } from '../clock/server';
import { isShellLanguage } from '../shell/routes';
import { commitApproval, saveReview, startRedFlagDraft } from './server';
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

export async function editReview(input: unknown) {
  return saveReview(input);
}

export async function approveReview(input: unknown) {
  return commitApproval(input);
}

export async function reviewRedFlags(input: unknown) {
  return startRedFlagDraft(input);
}
