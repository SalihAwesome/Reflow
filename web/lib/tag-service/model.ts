import { z } from 'zod';
import { slotIdSchema } from '../contracts';

export const tagSecret = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const timing = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('before-meal'), minutes: z.int().positive() }),
  z.object({ kind: z.literal('fixed-clock'), localTime: z.string(), timeZone: z.string() }),
]);

export const snapshotSchema = z.object({
  binding: z.uuid().nullable(),
  version: z.uuid().nullable(),
  city: z.string(),
  language: z.enum(['en', 'ar']),
  offsetMs: z.int(),
  lines: z.array(z.object({
    id: z.uuid(), slot: slotIdSchema.nullable(), timing: timing.nullable(), quantity: z.number().positive(), unit: z.string(),
  })),
});

export type TagSnapshot = z.infer<typeof snapshotSchema>;
