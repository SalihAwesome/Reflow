'use server';

import { assessHealth, stageScan } from './server';
import type { PickedAnswers } from '../engine/red-flags';

export async function saveScanSelection(input: unknown) {
  return stageScan(input);
}

export async function reviewHealthAnswers(intakeId: string, answers: PickedAnswers) {
  return assessHealth({ intakeId, answers, fastAnyway: false }, false);
}

export async function submitHealthAnswers(intakeId: string, answers: PickedAnswers, fastAnyway: boolean) {
  return assessHealth({ intakeId, answers, fastAnyway }, true);
}
