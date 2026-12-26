import 'server-only';

import { readAccount } from '../accounts/server';

// The shared functions report an ended session like any other refusal, so the account is asked before one is passed on.
export async function unlessEnded<T extends { kind: string }>(result: T, ...refusals: T['kind'][]) {
  return refusals.includes(result.kind) && !await readAccount() ? null : result;
}
