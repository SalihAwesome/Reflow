'use server';

import { acknowledgeAlert, recordCheckIn } from './server';

export async function saveCheckIn(input: unknown) {
  return recordCheckIn(input);
}

export async function acknowledgeCheckIn(input: unknown) {
  return acknowledgeAlert(input);
}
