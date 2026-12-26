import 'server-only';

import { z } from 'zod';
import { requestSupabaseAsService, revokeSession, type Session } from '../supabase/session';
import { accountLogin } from './login';
import { accountDetails, openSession, type Account } from './server';

const photoList = z.array(z.string()).nullable();
const photosPerRequest = 1000;

export type DeleteResult = 'deleted' | 'wrong-credentials' | 'too-many-attempts' | 'google-again' | 'demo' | 'signed-out' | 'unavailable';
type Refusal = 'signed-out' | 'demo' | 'wrong-credentials' | 'too-many-attempts' | 'unavailable';

// A person at an unlocked phone should not be able to lock the owner out, so this asks for the password again.
export async function confirmOwner(token: string, password: unknown):
  Promise<{ kind: Refusal } | { kind: 'owner'; account: Account; session: Session }> {
  const account = await accountDetails(token);
  if (!account) return { kind: 'signed-out' };
  if (account.demo) return { kind: 'demo' };
  const session = await openSession(account.email, password);
  return typeof session === 'string' ? { kind: session } : { kind: 'owner', account, session };
}

async function removeAccount(id: string) {
  const list = await requestSupabaseAsService('/rest/v1/rpc/account_photos', { account: id });
  const photos = list.ok ? photoList.parse(await list.json()) : null;
  if (!photos) return false;
  for (let offset = 0; offset < photos.length; offset += photosPerRequest) {
    const removed = await requestSupabaseAsService('/storage/v1/object/box-photos', { prefixes: photos.slice(offset, offset + photosPerRequest) }, 'DELETE');
    if (!removed.ok) return false;
  }
  const response = await requestSupabaseAsService('/rest/v1/rpc/delete_account', { account: id });
  return response.ok && await response.json() === true;
}

// An account with a password proves it with that password. One without proves it with a Google sign-in of the last 10 minutes.
export async function deleteOwnAccount(token: string, password: unknown): Promise<DeleteResult> {
  if (!password) {
    const account = await accountDetails(token);
    if (!account) return 'signed-out';
    if (account.demo) return 'demo';
    const login = await accountLogin(token);
    if (!login) return 'signed-out';
    if (login.password) return 'wrong-credentials';
    if (!login.googleNow) return 'google-again';
    return await removeAccount(account.id).catch(() => false) ? 'deleted' : 'unavailable';
  }
  const owner = await confirmOwner(token, password);
  if (owner.kind !== 'owner') return owner.kind;
  if (await removeAccount(owner.account.id).catch(() => false)) return 'deleted';
  await revokeSession(owner.session.access_token);
  return 'unavailable';
}
