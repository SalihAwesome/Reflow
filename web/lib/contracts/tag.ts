import { z } from 'zod';
import { missingSchema, slotIdSchema, utcTimeSchema } from './index';

const activeVersionSchema = z.strictObject({ value: z.uuid() });
const versionSchema = z.union([activeVersionSchema, missingSchema]);
const pickupSchema = z.strictObject({
  eventId: z.uuid(),
  occurredAt: utcTimeSchema,
  planVersion: versionSchema,
});
const slotWindowSchema = z.strictObject({
  doseId: z.uuid(),
  slot: slotIdSchema.nullable(),
  scheduledAt: utcTimeSchema,
  dueFrom: utcTimeSchema,
  dueUntil: utcTimeSchema,
}).refine(
  ({ dueFrom, scheduledAt, dueUntil }) =>
    Date.parse(dueFrom) <= Date.parse(scheduledAt) && Date.parse(scheduledAt) < Date.parse(dueUntil),
  'Expected dueFrom <= scheduledAt < dueUntil.',
);
const imageSchema = z.union([
  z.strictObject({
    kind: z.literal('packed'),
    etag: z.string().min(1),
    base64: z.base64(),
  }),
  z.strictObject({ kind: z.literal('cached'), etag: z.string().min(1) }),
  missingSchema,
]);
const clock = { serverTime: utcTimeSchema, demoOffsetMs: z.int() };
const pollSchema = z.discriminatedUnion('status', [
  z.strictObject({
    status: z.literal('active'),
    planVersion: activeVersionSchema,
    slots: z.array(slotWindowSchema),
    image: imageSchema,
    ...clock,
  }),
  z.strictObject({
    status: z.literal('inactive'),
    planVersion: missingSchema,
    slots: z.tuple([]),
    image: missingSchema,
    ...clock,
  }),
]);
export type TagPickup = z.infer<typeof pickupSchema>;
export type TagPollResponse = z.infer<typeof pollSchema>;
export const parsePickup = (input: unknown) => pickupSchema.safeParse(input);
export const parseTagPoll = (input: unknown) => pollSchema.safeParse(input);
