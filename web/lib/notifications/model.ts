import { z } from 'zod';
import { patientPlanStateSchema } from '../patient-plan/model';

const base64url = /^[A-Za-z0-9_-]+$/;
export const subscriptionSchema = z.object({
  endpoint: z.url().max(2_048),
  keys: z.object({ p256dh: z.string().length(87).regex(base64url), auth: z.string().length(22).regex(base64url) }),
});

export const notificationClientSchema = z.object({
  plan: patientPlanStateSchema.pick({ patientId: true, city: true, fake: true, active: true }),
  publicKey: z.string().nullable(),
});

export type NotificationPlan = z.infer<typeof notificationClientSchema>['plan'];

export function notificationPlan({ patientId, city, fake, active }: NotificationPlan): NotificationPlan {
  return { patientId, city, fake, active };
}

export const notificationFiringSchema = z.object({
  id: z.uuid(),
  firedAtMs: z.number().int().min(0).max(2 ** 48 - 1),
});

export type NotificationFiring = z.infer<typeof notificationFiringSchema>;

export const notificationRequestSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('subscribe'), language: z.enum(['ar', 'en']), subscription: subscriptionSchema }),
  z.object({ kind: z.literal('shown'), version: z.uuid(), tag: z.uuid(), timing: notificationFiringSchema.optional() }),
]);

// The supported demo browser uses Google's Web Push endpoint. Reject other
// origins, custom ports, credentials and URLs with query or fragment data.
export function chromePushEndpoint(endpoint: string) {
  const url = new URL(endpoint);
  return url.protocol === 'https:' && url.hostname === 'fcm.googleapis.com' && !url.port
    && !url.username && !url.password && !url.search && !url.hash && url.pathname.startsWith('/fcm/send/') && url.pathname.length > '/fcm/send/'.length;
}
