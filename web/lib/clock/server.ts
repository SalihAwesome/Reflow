import 'server-only';

import { cookies } from 'next/headers';
import { z } from 'zod';
import {
  readSupabaseAccessToken, requestSupabase, supabaseConfiguration, supabaseSessionCookie,
} from '../supabase/session';
import { wallTime } from './index';
import { createClockHandlers } from './handlers';
import { clockAccountSchema } from './types';

const credentialsSchema = z.object({ email: z.email(), password: z.string().min(1) });
const sessionSchema = z.object({ access_token: z.string().min(1), expires_in: z.int().positive() });

async function readClockAccount(accessToken: string) {
  const response = await requestSupabase('/rest/v1/rpc/clock_account', {}, accessToken);
  if (response.status === 401) return null;
  if (!response.ok) throw new Error('Clock account lookup failed');
  return clockAccountSchema.parse(await response.json());
}

export async function clockHandlers() {
  const accessToken = await readSupabaseAccessToken();

  async function write(path: string, body: object) {
    const response = await requestSupabase(path, body, accessToken);
    if (!response.ok) throw new Error('Demo clock write failed');
  }

  return createClockHandlers({
    wallTime,
    getAccount: async () => accessToken ? readClockAccount(accessToken) : null,
    realtime(pharmacyId) {
      if (!accessToken) return null;
      const { endpoint, publicKey } = supabaseConfiguration();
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

export async function signInToDemo(form: FormData, requiredRole?: NonNullable<z.infer<typeof clockAccountSchema>>['role']) {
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
  if (!account || (requiredRole && account.role !== requiredRole)) return null;
  (await cookies()).set(supabaseSessionCookie, access_token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: expires_in,
  });
  return account.role;
}
