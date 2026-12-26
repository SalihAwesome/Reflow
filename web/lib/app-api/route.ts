import 'server-only';

import type { z } from 'zod';
import { readSupabaseAccessToken } from '../supabase/session';

// The routes under /api/app answer the Android app with JSON. The rules stay in the functions that the pages use too.
const headers = { 'Cache-Control': 'private, no-store' };
const bodyLimit = 64 * 1024;

// Almost every answer names its `kind`. The version block of GET /api/app has none.
type Answer = object;

export const answer = <T extends Answer>(body: T) => Response.json(body, { headers });
export const refuse = (status: 400 | 401 | 403 | 503) => new Response(null, { status, headers });

export function sameOrigin(request: Request) {
  const origin = request.headers.get('origin');
  const site = request.headers.get('sec-fetch-site');
  return Boolean(origin) && (site ? site === 'same-origin' : origin === new URL(request.url).origin);
}

// `reply` answers null when the session ended in the meantime.
export async function answerPost<T>(request: Request, schema: z.ZodType<T>, reply: (input: T) => Promise<Answer | null>, session: 'session' | 'no-session' = 'session') {
  if (!sameOrigin(request) || !request.headers.get('content-type')?.startsWith('application/json')) return refuse(403);
  const text = await request.text().catch(() => null);
  if (text === null || text.length > bodyLimit) return refuse(400);
  let body: unknown;
  try { body = JSON.parse(text); } catch { return refuse(400); }
  const input = schema.safeParse(body);
  if (!input.success) return refuse(400);
  return answerWith(() => reply(input.data), session);
}

export async function answerGet(reply: () => Promise<Answer | null>, session: 'session' | 'no-session' = 'session') {
  return answerWith(reply, session);
}

async function answerWith(reply: () => Promise<Answer | null>, session: 'session' | 'no-session') {
  if (session === 'session' && !await readSupabaseAccessToken()) return refuse(401);
  try {
    const result = await reply();
    return result ? answer(result) : refuse(401);
  } catch {
    return refuse(503);
  }
}
