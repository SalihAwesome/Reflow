'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { isShellLanguage } from '../shell/routes';
import { requestSupabase, supabaseSessionCookie } from './session';

export async function signOut(lang: string) {
  const store = await cookies();
  const token = store.get(supabaseSessionCookie)?.value;
  if (token) {
    // Demo accounts are shared, so only revoke this visitor's session.
    await requestSupabase('/auth/v1/logout?scope=local', {}, token).catch(() => null);
  }
  store.delete({ name: supabaseSessionCookie, path: '/' });
  redirect(isShellLanguage(lang) ? '/' + lang : '/en');
}
