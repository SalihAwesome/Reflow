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
  return fetch(new URL(path, endpoint), {
    method: 'POST', headers, body: JSON.stringify(body), cache: 'no-store',
    redirect: 'error', signal: AbortSignal.timeout(8_000),
  });
}
