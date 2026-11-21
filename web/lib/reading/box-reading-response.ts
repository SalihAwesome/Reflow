import { z } from 'zod';

// The body of POST /api/read-box. The server builds it; the browser parses it.
const field = z.strictObject({
  value: z.string().trim().min(1),
  confidence: z.number().min(0).max(1),
});

export const unreadableReasons = [
  'model-reported-unreadable',
  'field-unreadable',
  'reply-not-parsed',
  'refusal',
  'truncated',
] as const;
export type UnreadableReason = (typeof unreadableReasons)[number];

export const readBoxResponseSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('read'),
    fake: z.literal(false),
    fields: z.strictObject({ brand: field, activeIngredient: field, strength: field, form: field }),
  }),
  z.strictObject({ kind: z.literal('unreadable'), fake: z.literal(false), reason: z.enum(unreadableReasons) }),
]);
export type ReadBoxResponse = z.infer<typeof readBoxResponseSchema>;

export const readBoxErrors = ['no-photo', 'not-jpeg', 'too-large', 'ai-not-configured', 'ai-unavailable'] as const;
export type ReadBoxError = (typeof readBoxErrors)[number];
export const readBoxErrorSchema = z.strictObject({ error: z.enum(readBoxErrors) });
