import 'server-only';

import { z } from 'zod';
import { requestSupabase } from '../supabase/session';

export const accountPassword = z.string().min(8).max(72);

const authError = z.object({
  error_code: z.string().optional(), code: z.union([z.string(), z.number()]).optional(),
  msg: z.string().optional(), message: z.string().optional(),
});

export async function authErrorCode(response: Response) {
  const error = authError.safeParse(await response.json().catch(() => null));
  if (!error.success) return null;
  const code = error.data.error_code ?? error.data.code;
  const message = error.data.msg ?? error.data.message ?? '';
  if (code === 'email_exists' || code === 'user_already_exists' || /already (?:been registered|exists)/i.test(message)) return 'email_exists';
  return code ?? null;
}

// Supabase ends every other session of the account when its password changes.
export async function setPassword(accessToken: string, password: string) {
  const response = await requestSupabase('/auth/v1/user', { password }, accessToken, 'PUT');
  if (response.ok) return 'changed';
  if (response.status === 401 || response.status === 403) return 'expired';
  const code = await authErrorCode(response);
  if (code === 'same_password') return 'same-password';
  return code === 'weak_password' ? 'weak-password' : 'unavailable';
}
