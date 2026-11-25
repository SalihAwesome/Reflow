import { z } from 'zod';
import { bandProtocol } from './protocol';
import { scheduledDay } from './schedule';

export const bandSourceKey = z.string().min(3).max(180).regex(/^(ble:.+|sim:[A-Za-z]+|replay)$/);
export const packetBody = z.strictObject({
  operation: z.literal('relay'), versionId: z.uuid(), source: bandSourceKey,
  hex: z.string().regex(new RegExp(`^(?:[0-9a-f]{2}){1,${bandProtocol.maxRecordBytes}}$`)),
});
// Supabase band receipts use deterministic hashes stored as PostgreSQL UUIDs.
export const bandReceiptId = z.guid();
export const ackBody = z.strictObject({ operation: z.literal('acknowledge'), id: bandReceiptId });

export const bandTiming = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('fixed-clock'), localTime: z.string(), timeZone: z.string() }),
  z.object({ kind: z.literal('before-meal'), minutes: z.int().positive() }),
]);

const reading = z.object({
  id: bandReceiptId, timeMs: z.number(), simulated: z.boolean(), tremorShareBps: z.number(),
  heartRateBpm: z.number().nullable(), skinConductanceResponses: z.number(), activity: z.number(),
});
export const summarySchema = reading.extend({
  kind: z.literal('summary'), tremorMinutes: z.number(), batteryPercent: z.number(),
});
export const eventSchema = reading.extend({
  kind: z.literal('event'), type: z.enum(Object.keys(bandProtocol.eventTypes) as [keyof typeof bandProtocol.eventTypes]),
  confidenceBps: z.number(),
});
export const stateSchema = z.object({
  fake: z.boolean(),
  canRecord: z.boolean(),
  plan: z.object({
    id: z.uuid(),
    city: z.string(),
    lines: z.array(z.object({
      drugClass: z.string().nullable(), slot: z.enum(['suhoor', 'iftar', 'night']).nullable(), timing: bandTiming.nullable(),
    })),
  }).nullable(),
  summaries: z.array(summarySchema),
  events: z.array(eventSchema),
  acknowledged: z.array(bandReceiptId),
});
export type BandState = z.infer<typeof stateSchema>;

export const emptyBandState: BandState = {
  fake: true, canRecord: false, plan: null, summaries: [], events: [], acknowledged: [],
};

export function bandStateUrl(time: number) {
  return '/api/band?day=' + encodeURIComponent(scheduledDay(time));
}
