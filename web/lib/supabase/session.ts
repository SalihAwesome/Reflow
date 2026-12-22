import 'server-only';

import { cookies } from 'next/headers';
import { z } from 'zod';

export const supabaseSessionCookie = 'reflow-access-token';
export const supabaseRefreshCookie = 'reflow-refresh-token';

const cookieOptions = {
  httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/',
} as const;
const renewalDays = 30;

export const sessionSchema = z.object({
  access_token: z.string().min(1), refresh_token: z.string().min(1), expires_in: z.int().positive(),
});
export type Session = z.infer<typeof sessionSchema>;
type CookieStore = {
  set: (name: string, value: string, options: typeof cookieOptions & { maxAge: number }) => unknown;
  delete: (cookie: { name: string; path: string }) => unknown;
};

export function writeSession(store: CookieStore, session: Session, keep: boolean) {
  // The browser drops the token a minute before Supabase refuses it. A missing token is what makes proxy.ts renew it.
  store.set(supabaseSessionCookie, session.access_token, { ...cookieOptions, maxAge: Math.max(session.expires_in - 60, 1) });
  if (keep) store.set(supabaseRefreshCookie, session.refresh_token, { ...cookieOptions, maxAge: renewalDays * 24 * 60 * 60 });
  else store.delete({ name: supabaseRefreshCookie, path: '/' });
}

export function clearSession(store: Pick<CookieStore, 'delete'>) {
  for (const name of [supabaseSessionCookie, supabaseRefreshCookie]) store.delete({ name, path: '/' });
}

// Demo accounts are shared, so this ends only the one session. The cookies go even when Supabase cannot be reached.
export async function revokeSession(accessToken: string) {
  await requestSupabase('/auth/v1/logout?scope=local', {}, accessToken).catch(() => null);
}

export async function readSupabaseAccessToken() {
  return (await cookies()).get(supabaseSessionCookie)?.value;
}

export function supabaseConfiguration() {
  const endpoint = process.env.SUPABASE_URL;
  const publicKey = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!endpoint || !publicKey?.startsWith('sb_publishable_')) {
    throw new Error('Missing Supabase public configuration');
  }
  return { endpoint, publicKey };
}

export async function requestSupabase(path: string, body: object, accessToken?: string, method: 'POST' | 'PUT' = 'POST') {
  const { endpoint, publicKey } = supabaseConfiguration();
  const headers = new Headers({ apikey: publicKey, 'Content-Type': 'application/json' });
  if (accessToken) headers.set('Authorization', 'Bearer ' + accessToken);
  return sendSupabase(endpoint, path, headers, { method, body: JSON.stringify(body) });
}

export async function requestSupabaseAsService(path: string, body: object | null, method: 'POST' | 'DELETE' = 'POST') {
  const endpoint = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!endpoint || !key) throw new Error('Missing Supabase server configuration');
  const headers = new Headers({ apikey: key, 'Content-Type': 'application/json' });
  if (!key.startsWith('sb_secret_')) headers.set('Authorization', 'Bearer ' + key);
  return sendSupabase(endpoint, path, headers, { method, body: body === null ? undefined : JSON.stringify(body) });
}

function sendSupabase(endpoint: string, path: string, headers: Headers, init: RequestInit) {
  return fetch(new URL(path, endpoint), {
    ...init, headers, cache: 'no-store',
    redirect: 'error', signal: AbortSignal.timeout(8_000),
  });
}
