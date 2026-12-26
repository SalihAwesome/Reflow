import 'server-only';

import { createHash, randomUUID } from 'node:crypto';
import { sendNotification, WebPushError } from 'web-push';
import { z } from 'zod';
import { monitorMarkup } from '../monitoring/copy';
import { sendAppMessage, type Delivery, type FirebaseAccount } from './firebase';
import { pushServiceEndpoint, subscriptionSchema } from './model';
import { serviceRpc, type configuredVapid } from './server';

const shared = { id: z.uuid(), account: z.uuid(), role: z.string(), language: z.enum(['en', 'ar']) };
const noticesSchema = z.array(z.union([
  z.object({ ...shared, kind: z.enum(['alert', 'summary', 'chat']), address: z.string() }),
  // A browser is told only about chat here. Its alerts and summaries go through the monitoring queue.
  z.object({ ...shared, kind: z.literal('chat'), address: z.null(), subscription: subscriptionSchema }),
]));
type Notice = z.infer<typeof noticesSchema>[number];
type Channels = { vapidDetails: ReturnType<typeof configuredVapid>; firebase: FirebaseAccount | null };

async function deliver(notice: Notice, { vapidDetails, firebase }: Channels): Promise<Delivery> {
  if (notice.address !== null) {
    return firebase ? sendAppMessage(firebase, { address: notice.address, kind: notice.kind, receiver: notice.account }) : 'retry';
  }
  if (!vapidDetails) return 'retry';
  if (!pushServiceEndpoint(notice.subscription.endpoint)) return 'gone';
  const lang = notice.language;
  try {
    await sendNotification(notice.subscription, JSON.stringify({
      title: 'Reflow', body: monitorMarkup[lang].newMessage, tag: notice.id, lang,
      patientId: notice.account, path: notice.role === 'pharmacist' ? '/console/chat' : '/chat',
    }), {
      TTL: 3_600, urgency: 'high', vapidDetails, timeout: 3_000,
      topic: createHash('sha256').update(notice.id).digest('base64url').slice(0, 32),
    });
    return 'sent';
  } catch (error) {
    return error instanceof WebPushError && (error.statusCode === 404 || error.statusCode === 410) ? 'gone' : 'retry';
  }
}

export async function deliverNotices(channels: Channels) {
  // The database leaves what cannot be sent now, so nothing is marked or held for a missing channel.
  const reachable = [channels.firebase && 'app', channels.vapidDetails && 'browser'].filter(Boolean);
  const attempt = randomUUID();
  const started = performance.now();
  let sent = 0;
  let failed = 0;
  while (reachable.length && performance.now() - started < 35_000) {
    const response = await serviceRpc('claim_notices', { attempt, channels: reachable });
    const notices = noticesSchema.parse(await response.json());
    if (!notices.length) break;
    const results = await Promise.allSettled(notices.map(async (notice) => {
      const outcome = await deliver(notice, channels);
      await serviceRpc('finish_notice', { notice_id: notice.id, attempt, outcome });
      return outcome;
    }));
    for (const result of results) {
      if (result.status === 'rejected' || result.value === 'retry') failed += 1;
      else if (result.value === 'sent') sent += 1;
    }
  }
  return { sent, failed };
}
