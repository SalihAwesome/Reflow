'use server';

import { refresh } from 'next/cache';
import { commitApproval, saveReview, startRedFlagDraft } from './server';
import type { ReviewResult } from './model';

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
