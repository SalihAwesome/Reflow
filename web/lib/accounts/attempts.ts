import 'server-only';

import { createHmac } from 'node:crypto';
import { requestSupabaseAsService } from '../supabase/session';

// Vercel sets these two itself, so a visitor cannot choose the address.
export function clientAddress(headers: Pick<Headers, 'get'>) {
  return headers.get('x-vercel-forwarded-for')?.split(',')[0].trim() || headers.get('x-real-ip')?.trim() || 'local';
}

// The database gets a keyed hash, so it never holds an email or a network address.
function hashed(value: string) {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) throw new Error('Missing Supabase server configuration');
  const key = createHmac('sha256', secret).update('reflow-attempts').digest();
  return createHmac('sha256', key).update(value.toLowerCase()).digest('hex');
}

// Counts one sign-up or reset mail. When nothing can count, nothing is allowed.
// Each has its own count for the email, so sign-ups with somebody's email don't keep them from a reset mail.
export async function takeAttempt(kind: 'sign-up' | 'reset', email: string, address: string) {
  try {
    const response = await requestSupabaseAsService('/rest/v1/rpc/take_attempt', {
      email_key: hashed(kind + ':' + email), address_key: hashed('address:' + address),
    });
    const allowed: unknown = response.ok ? await response.json() : null;
    if (typeof allowed !== 'boolean') return 'unavailable';
    return allowed ? 'allowed' : 'too-many-attempts';
  } catch {
    return 'unavailable';
  }
}
