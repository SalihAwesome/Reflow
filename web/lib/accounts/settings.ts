'use server';

import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { isShellLanguage } from '../shell/routes';
import {
  clearSession, readSupabaseAccessToken, requestSupabase, requestSupabaseAsService, revokeSession, supabaseRefreshCookie, writeSession, type Session,
} from '../supabase/session';
import { accountPassword, setPassword } from './password';
import { signInHref } from './roles';
import { accountDetails, openSession, type Account } from './server';

export type SettingsResult = {
  kind: 'saved' | 'invalid' | 'demo' | 'wrong-credentials' | 'too-many-attempts' | 'weak-password' | 'same-password' | 'signed-out' | 'unavailable';
};

const nameField = z.string().trim().min(1).max(120);
const photoList = z.array(z.string()).nullable();
const photosPerRequest = 1000;

export async function renameAccount(_previous: SettingsResult | null, form: FormData): Promise<SettingsResult> {
  const name = nameField.safeParse(form.get('name'));
  if (!name.success) return { kind: 'invalid' };
  try {
    const token = await readSupabaseAccessToken();
    if (!token) return { kind: 'signed-out' };
    const response = await requestSupabase('/rest/v1/rpc/rename_account', { new_name: name.data }, token);
    if (!response.ok) return { kind: response.status === 401 ? 'signed-out' : 'unavailable' };
    if (await response.json() !== true) return { kind: 'demo' };
  } catch {
    return { kind: 'unavailable' };
  }
  revalidatePath('/[lang]', 'layout');
  return { kind: 'saved' };
}

// A person at an unlocked phone should not be able to lock the owner out, so both actions below ask for the password again.
async function confirmOwner(password: unknown): Promise<SettingsResult | { kind: 'owner'; account: Account; session: Session }> {
  const token = await readSupabaseAccessToken();
  const account = token ? await accountDetails(token) : null;
  if (!account) return { kind: 'signed-out' };
  if (account.demo) return { kind: 'demo' };
  const session = await openSession(account.email, password);
  return typeof session === 'string' ? { kind: session } : { kind: 'owner', account, session };
}

export async function changePassword(_previous: SettingsResult | null, form: FormData): Promise<SettingsResult> {
  const password = accountPassword.safeParse(form.get('newPassword'));
  if (!password.success) return { kind: 'invalid' };
  try {
    const owner = await confirmOwner(form.get('password'));
    if (owner.kind !== 'owner') return owner;
    const result = await setPassword(owner.session.access_token, password.data);
    if (result !== 'changed') {
      await revokeSession(owner.session.access_token);
      return { kind: result === 'expired' ? 'unavailable' : result };
    }
    const store = await cookies();
    writeSession(store, owner.session, store.get(supabaseRefreshCookie) !== undefined);
    return { kind: 'saved' };
  } catch {
    return { kind: 'unavailable' };
  }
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

export async function deleteAccount(lang: string, _previous: SettingsResult | null, form: FormData): Promise<SettingsResult> {
  if (!isShellLanguage(lang)) return { kind: 'unavailable' };
  if (form.get('understood') !== 'on') return { kind: 'invalid' };
  try {
    const owner = await confirmOwner(form.get('password'));
    if (owner.kind !== 'owner') return owner;
    if (!await removeAccount(owner.account.id).catch(() => false)) {
      await revokeSession(owner.session.access_token);
      return { kind: 'unavailable' };
    }
    clearSession(await cookies());
  } catch {
    return { kind: 'unavailable' };
  }
  redirect(signInHref(lang, undefined, 'account-deleted'));
}
