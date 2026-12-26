'use server';

import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { isShellLanguage } from '../shell/routes';
import {
  clearSession, readSupabaseAccessToken, requestSupabase, revokeSession, supabaseRefreshCookie, writeSession,
} from '../supabase/session';
import { accountPassword, setPassword } from './password';
import { signInHref } from './roles';
import { confirmOwner, deleteOwnAccount } from './owner';

export type SettingsResult = {
  kind: 'saved' | 'invalid' | 'demo' | 'wrong-credentials' | 'too-many-attempts' | 'weak-password' | 'same-password' | 'google-again' | 'signed-out' | 'unavailable';
};

const nameField = z.string().trim().min(1).max(120);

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

export async function changePassword(_previous: SettingsResult | null, form: FormData): Promise<SettingsResult> {
  const password = accountPassword.safeParse(form.get('newPassword'));
  if (!password.success) return { kind: 'invalid' };
  try {
    const token = await readSupabaseAccessToken();
    if (!token) return { kind: 'signed-out' };
    const owner = await confirmOwner(token, form.get('password'));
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

export async function deleteAccount(lang: string, _previous: SettingsResult | null, form: FormData): Promise<SettingsResult> {
  if (!isShellLanguage(lang)) return { kind: 'unavailable' };
  if (form.get('understood') !== 'on') return { kind: 'invalid' };
  try {
    const token = await readSupabaseAccessToken();
    if (!token) return { kind: 'signed-out' };
    const result = await deleteOwnAccount(token, form.get('password'));
    if (result !== 'deleted') return { kind: result };
    clearSession(await cookies());
  } catch {
    return { kind: 'unavailable' };
  }
  redirect(signInHref(lang, undefined, 'account-deleted'));
}
