import 'server-only';

import { cookies } from 'next/headers';
import { z } from 'zod';
import type { Session } from '../supabase/session';
import { languages, type ShellLanguage } from '../shell/routes';
import type { DestinationId } from './roles';
import { parseDestination } from './roles';

// Two cookies of their own, both short-lived. No page reads them as a session.
const flowCookie = 'reflow-google-flow';
const pendingCookie = 'reflow-google-pending';
const options = { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production' } as const;
const minutes = 10 * 60;

const next = z.string().optional().transform(parseDestination);
const flowSchema = z.object({ verifier: z.string().min(1), lang: z.enum(languages), next });
const pendingSchema = z.object({
  access_token: z.string().min(1), refresh_token: z.string().min(1), name: z.string(), email: z.string(), next,
});

async function read<T>(name: string, schema: z.ZodType<T>): Promise<T | null> {
  try {
    return schema.parse(JSON.parse((await cookies()).get(name)?.value ?? ''));
  } catch {
    return null;
  }
}

export async function writeFlow(flow: { verifier: string; lang: ShellLanguage; next?: DestinationId }) {
  (await cookies()).set(flowCookie, JSON.stringify(flow), { ...options, path: '/api/auth/google', maxAge: minutes });
}

export async function takeFlow() {
  const flow = await read(flowCookie, flowSchema);
  (await cookies()).delete({ name: flowCookie, path: '/api/auth/google' });
  return flow;
}

export async function writePending(session: Session, person: { name: string; email: string; next?: DestinationId }) {
  const { access_token, refresh_token } = session;
  (await cookies()).set(pendingCookie, JSON.stringify({ access_token, refresh_token, ...person }), { ...options, path: '/', maxAge: minutes });
}

export const readPending = () => read(pendingCookie, pendingSchema);

export async function clearPending() {
  (await cookies()).delete({ name: pendingCookie, path: '/' });
}
