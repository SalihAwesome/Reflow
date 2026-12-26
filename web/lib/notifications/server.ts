import 'server-only';

import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { sendNotification, WebPushError } from 'web-push';
import { z } from 'zod';
import { wallTime } from '../clock';
import { topics } from '../contracts';
import { patientPlanSchema } from '../patient-plan/model';
import { requestSupabaseAsService } from '../supabase/session';
import { pushServiceEndpoint, subscriptionSchema } from './model';
import { notificationPayload } from './payload';
import { dueNotifications, sendDueNotifications } from './schedule';

const storedSubscription = subscriptionSchema.extend({ id: z.uuid(), language: z.enum(['ar', 'en']) });
const targetsSchema = z.array(z.object({
  patientId: z.uuid(), city: z.string(), offsetMs: z.int(), plan: patientPlanSchema,
  subscriptions: z.array(storedSubscription).nullable(),
}));

export function configuredVapid() {
  const { REFLOW_VAPID_SUBJECT: subject, REFLOW_VAPID_PUBLIC_KEY: publicKey,
    REFLOW_VAPID_PRIVATE_KEY: privateKey } = process.env;
  return subject && publicKey && privateKey ? { subject, publicKey, privateKey } : null;
}

export const vapidPublicKey = () => configuredVapid()?.publicKey ?? null;

export function isNotificationCronAuthorized(header: string | null) {
  const expected = process.env.REFLOW_NOTIFICATION_CRON_SECRET;
  if (!header || !expected || expected.length < 32) return false;
  const digest = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(digest(header), digest(expected));
}

export async function serviceRpc(name: string, body: object) {
  const response = await requestSupabaseAsService('/rest/v1/rpc/' + name, body);
  if (!response.ok) throw new Error('Notification data could not be accessed');
  return response;
}

export async function deliverCronNotifications() {
  const vapidDetails = configuredVapid();
  if (!vapidDetails) throw new Error('Missing notification configuration');
  const startedAt = performance.now();
  const { urgency, ttlSeconds } = topics.notifications.delivery.value;
  let after: string | null = null;
  let sent = 0;
  let failed = 0;
  for (;;) {
    const result = await serviceRpc('reflow_push_targets', { after_patient: after });
    const targets = targetsSchema.parse(await result.json());
    if (!targets.length) break;
    for (const target of targets) {
      const now = wallTime() + target.offsetMs;
      const reminders = await dueNotifications(target.plan, target.city, now);
      for (const subscription of target.subscriptions ?? []) {
        if (!pushServiceEndpoint(subscription.endpoint)) continue;
        const attempt = randomUUID();
        const claim = (tag: string) => ({
          plan_version: target.plan.id, device_id: subscription.id, notification_tag: tag, push_attempt: attempt,
        });
        try {
          await sendDueNotifications(reminders, {
            async claim({ tag, doseIds }) {
              const result = await serviceRpc('claim_reflow_push', { ...claim(tag), scheduled_doses: doseIds });
              return z.boolean().parse(await result.json());
            },
            async send(reminder) {
              const remaining = reminder.expiresAt - (wallTime() + target.offsetMs);
              const TTL = Math.min(ttlSeconds, Math.floor(remaining / 1_000));
              if (TTL <= 0) {
                await serviceRpc('finish_reflow_push', { ...claim(reminder.tag), outcome: 'retry' });
                return;
              }
              let outcome: 'sent' | 'expired' | 'retry';
              try {
                await sendNotification(subscription, JSON.stringify(notificationPayload(reminder, subscription.language, target.patientId)), {
                  TTL, urgency, vapidDetails, timeout: 5_000,
                  topic: createHash('sha256').update(reminder.tag).digest('base64url').slice(0, 32),
                });
                outcome = 'sent';
                sent += 1;
              } catch (error) {
                outcome = error instanceof WebPushError && (error.statusCode === 404 || error.statusCode === 410)
                  ? 'expired' : 'retry';
                if (outcome === 'retry') failed += 1;
              }
              await serviceRpc('finish_reflow_push', { ...claim(reminder.tag), outcome });
            },
          });
        } catch {
          failed += 1;
        }
      }
      if (performance.now() - startedAt > 45_000) return { sent, failed: failed + 1 };
    }
    after = targets[targets.length - 1].patientId;
  }
  return { sent, failed };
}
