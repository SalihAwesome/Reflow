import { z } from 'zod';
import data from '../../generated/shared/box-reading.json';

const nonempty = z.string().trim().min(1);
const positiveInt = z.int().positive();

const configSchema = z.strictObject({
  match: z.strictObject({
    status: z.literal('default'),
    id: z.literal('D7'),
    value: z.strictObject({ fieldConfidence: z.number().min(0).max(1), nameSimilarity: z.number().min(0).max(1) }),
  }),
  photo: z.strictObject({
    status: z.literal('default'),
    id: z.literal('D12'),
    value: z.strictObject({
      maxWidthPx: positiveInt,
      mimeType: z.literal('image/jpeg'),
      jpegQuality: z.number().gt(0).max(1),
    }),
  }),
  model: z.strictObject({
    status: z.literal('default'),
    id: z.literal('D14'),
    value: z.strictObject({ name: nonempty, output: z.literal('json-schema') }),
  }),
  maxUploadBytes: z.strictObject({ status: z.literal('verified'), value: positiveInt, source: nonempty }),
  call: z.strictObject({
    status: z.literal('default'),
    note: nonempty,
    value: z.strictObject({
      maxDurationSeconds: positiveInt,
      requestTimeoutMs: positiveInt,
      maxRetries: z.int().nonnegative(),
      maxTokens: positiveInt,
      effort: z.enum(['low', 'medium', 'high', 'xhigh', 'max']),
    }).refine(
      ({ maxDurationSeconds, requestTimeoutMs, maxRetries }) =>
        requestTimeoutMs * (maxRetries + 1) < maxDurationSeconds * 1000,
      { message: 'Every attempt must fit inside the route duration.' },
    ),
  }),
});

export type BoxReadingConfig = z.infer<typeof configSchema>;
export const loadBoxReadingConfig = (input: unknown = data) => configSchema.safeParse(input);

function requireConfig(): BoxReadingConfig {
  const result = loadBoxReadingConfig();
  if (result.success) return result.data;
  throw new Error('box-reading.json: invalid contract', { cause: result.error });
}

export const boxReadingConfig = requireConfig();
