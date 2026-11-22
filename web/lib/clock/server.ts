import 'server-only';

import { cookies } from 'next/headers';
import { z } from 'zod';
import { wallTime } from './index';
import { createClockHandlers } from './handlers';
import { clockAccountSchema } from './types';

const sessionCookie = 'reflow-access-token';
const credentialsSchema = z.object({ email: z.email(), password: z.string().min(1) });
const sessionSchema = z.object({ access_token: z.string().min(1), expires_in: z.int().positive() });

function configuration() {
  const endpoint = process.env.SUPABASE_URL;
  const publicKey = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!endpoint || !publicKey?.startsWith('sb_publishable_')) {
    throw new Error('Missing Supabase public configuration');
  }
  return { endpoint, publicKey };
}

async function requestSupabase(path: string, body: object, accessToken?: string) {
  const { endpoint, publicKey } = configuration();
  const headers = new Headers({ apikey: publicKey, 'Content-Type': 'application/json' });
  if (accessToken) headers.set('Authorization', 'Bearer ' + accessToken);
  return fetch(new URL(path, endpoint), {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(8_000),
  });
}

async function readClockAccount(accessToken: string) {
  const response = await requestSupabase('/rest/v1/rpc/clock_account', {}, accessToken);
  if (response.status === 401) return null;
  if (!response.ok) throw new Error('Clock account lookup failed');
  return clockAccountSchema.parse(await response.json());
}

export async function clockHandlers() {
  const accessToken = (await cookies()).get(sessionCookie)?.value;

  async function write(path: string, body: object) {
    const response = await requestSupabase(path, body, accessToken);
    if (!response.ok) throw new Error('Demo clock write failed');
  }

  return createClockHandlers({
    wallTime,
    getAccount: async () => accessToken ? readClockAccount(accessToken) : null,
    realtime(pharmacyId) {
      if (!accessToken) return null;
      const { endpoint, publicKey } = configuration();
      const url = new URL('/realtime/v1/websocket', endpoint);
      url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
      url.searchParams.set('apikey', publicKey);
      url.searchParams.set('vsn', '1.0.0');
      return { url: url.href, pharmacyId, accessToken };
    },
    setOffset: (offsetMs) => write('/rest/v1/rpc/set_demo_clock_offset', { offset_ms: offsetMs }),
    reset: () => write('/rest/v1/rpc/reset_demo', {}),
  });
}

export async function signInToDemo(form: FormData) {
  const credentials = credentialsSchema.safeParse({
    email: form.get('email'),
    password: form.get('password'),
  });
  if (!credentials.success) return null;

  const response = await requestSupabase('/auth/v1/token?grant_type=password', credentials.data);
  if (response.status === 400 || response.status === 401) return null;
  if (!response.ok) throw new Error('Demo sign-in unavailable');
  const { access_token, expires_in } = sessionSchema.parse(await response.json());
  const account = await readClockAccount(access_token);
  if (!account) return null;
  (await cookies()).set(sessionCookie, access_token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: expires_in,
  });
  return account.role;
}
