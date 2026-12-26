import 'server-only';

import { z } from 'zod';
import { requestSupabase } from '../supabase/session';

const loginSchema = z.object({ id: z.uuid(), password: z.boolean(), google: z.boolean(), googleNow: z.boolean() });

// How the person of this session can sign in, and whether the session came from Google. null when it ended.
export async function accountLogin(token: string) {
  const response = await requestSupabase('/rest/v1/rpc/my_login', {}, token);
  if (response.status === 401) return null;
  if (!response.ok) throw new Error('Login lookup failed');
  return loginSchema.parse(await response.json());
}
