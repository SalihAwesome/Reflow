import 'server-only';

import { createSign } from 'node:crypto';
import { z } from 'zod';
import { wallTime } from '../clock';

const tokenUrl = 'https://oauth2.googleapis.com/token';
const sendTimeoutMs = 3_000;
const accountSchema = z.object({ project_id: z.string().min(1), client_email: z.string().min(1), private_key: z.string().min(1) });
const tokenSchema = z.object({ access_token: z.string().min(1), expires_in: z.number().positive() });
const errorSchema = z.object({ error: z.object({ details: z.array(z.object({
  errorCode: z.string().optional(),
  fieldViolations: z.array(z.object({ field: z.string().optional() })).optional(),
})).default([]) }) });

export type FirebaseAccount = z.infer<typeof accountSchema>;
export type Delivery = 'sent' | 'gone' | 'retry';

export function firebaseAccount(): FirebaseAccount | null {
  const text = process.env.REFLOW_FIREBASE_SERVICE_ACCOUNT;
  if (!text) return null;
  try {
    return accountSchema.parse(JSON.parse(text));
  } catch {
    console.error('REFLOW_FIREBASE_SERVICE_ACCOUNT is not a service account');
    return null;
  }
}

const base64url = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');

function assertion(account: FirebaseAccount) {
  const issued = Math.floor(wallTime() / 1_000);
  const unsigned = base64url({ alg: 'RS256', typ: 'JWT' }) + '.' + base64url({
    iss: account.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: tokenUrl, iat: issued, exp: issued + 3_600,
  });
  return unsigned + '.' + createSign('RSA-SHA256').update(unsigned).sign(account.private_key, 'base64url');
}

// Messages that are sent together share one request for a token.
let cached: { owner: string; until: number; token: Promise<string> } | undefined;

function accessToken(account: FirebaseAccount) {
  const owner = account.client_email + account.private_key;
  if (cached?.owner === owner && wallTime() < cached.until) return cached.token;
  const entry = { owner, until: Infinity, token: Promise.resolve('') };
  entry.token = (async () => {
    const response = await fetch(tokenUrl, {
      method: 'POST', signal: AbortSignal.timeout(sendTimeoutMs),
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: assertion(account) }),
    });
    if (!response.ok) throw new Error('Firebase sign-in failed with status ' + response.status);
    const { access_token: token, expires_in: seconds } = tokenSchema.parse(await response.json());
    entry.until = wallTime() + (seconds - 300) * 1_000;
    return token;
  })();
  entry.token.catch(() => { if (cached === entry) cached = undefined; });
  cached = entry;
  return entry.token;
}

// Only an answer that names this app removes its device. A wrong project or a broken request must not.
function deviceIsGone(status: number, body: unknown) {
  const parsed = errorSchema.safeParse(body);
  if (!parsed.success) return false;
  const { details } = parsed.data.error;
  if (status === 404) return details.some(({ errorCode }) => errorCode === 'UNREGISTERED');
  return status === 400 && details.some(({ fieldViolations }) =>
    fieldViolations?.some(({ field }) => field === 'message.fid' || field === 'message.token'));
}

/** The message holds no health data. The app loads the details with its own session. */
export async function sendAppMessage(
  account: FirebaseAccount,
  { address, kind, receiver }: { address: string; kind: 'alert' | 'summary' | 'chat'; receiver: string },
): Promise<Delivery> {
  try {
    // Before the send, so a slow sign-in does not use up the time of the send.
    const token = await accessToken(account);
    const response = await fetch(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(account.project_id)}/messages:send`, {
      method: 'POST', signal: AbortSignal.timeout(sendTimeoutMs),
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: {
        fid: address,
        data: { kind, account: receiver },
        // Firebase keeps only four collapse keys for a phone, so the kind is the key.
        android: { priority: kind === 'summary' ? 'NORMAL' : 'HIGH', ttl: '3600s', collapse_key: kind },
      } }),
    });
    if (response.ok) return 'sent';
    if (response.status === 401) cached = undefined;
    if (deviceIsGone(response.status, await response.json().catch(() => null))) return 'gone';
    console.error('Firebase did not take a message, status ' + response.status);
  } catch (error) {
    console.error('Firebase could not be reached', error instanceof Error ? error.message : '');
  }
  return 'retry';
}
