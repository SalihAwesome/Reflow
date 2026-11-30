import 'server-only';

import { cookies } from 'next/headers';

export const supabaseSessionCookie = 'reflow-access-token';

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

export async function requestSupabase(path: string, body: object, accessToken?: string) {
  const { endpoint, publicKey } = supabaseConfiguration();
  const headers = new Headers({ apikey: publicKey, 'Content-Type': 'application/json' });
  if (accessToken) headers.set('Authorization', 'Bearer ' + accessToken);
  return sendSupabase(endpoint, path, headers, { method: 'POST', body: JSON.stringify(body) });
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
