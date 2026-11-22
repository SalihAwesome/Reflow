import { z } from 'zod';

export const demoAccessSchema = z.object({ pharmacyId: z.string(), offsetMs: z.int() });
export const clockAccountSchema = z.object({
  role: z.enum(['admin', 'pharmacist', 'patient', 'caregiver']),
  demo: demoAccessSchema.nullable(),
}).nullable();

const realtimeSchema = z.object({
  url: z.url(),
  pharmacyId: z.string(),
  accessToken: z.string().min(1),
});

export const clockReadingSchema = z.object({ serverTimeMs: z.number(), offsetMs: z.int() });
export const clockResponseSchema = clockReadingSchema.extend({ realtime: realtimeSchema.nullable() });

export const minuteCountSchema = z.int().min(0);
export const demoActionSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('jump'), slot: z.enum(['iftar', 'suhoor']), minutes: minuteCountSchema }),
  z.object({ kind: z.literal('reset') }),
]);

export type ClockAccount = z.infer<typeof clockAccountSchema>;
export type ClockReading = z.infer<typeof clockReadingSchema>;
export type ClockResponse = z.infer<typeof clockResponseSchema>;
export type DemoAction = z.infer<typeof demoActionSchema>;
export type RealtimeClock = z.infer<typeof realtimeSchema>;
