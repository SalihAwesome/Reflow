import 'server-only';

import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { readBoxResponseSchema, readBoxErrorSchema } from './box-reading-response';

const evidenceSchema = z.strictObject({
  patientId: z.uuid(),
  photoHash: z.string(),
  barcode: z.string().nullable(),
  browserBarcode: z.string().nullable(),
  codeConflict: z.boolean(),
  ai: z.union([readBoxResponseSchema, readBoxErrorSchema]),
  partial: z.object({
    brand: z.object({ value: z.string().nullable(), confidence: z.number() }),
    activeIngredient: z.object({ value: z.string().nullable(), confidence: z.number() }),
    strength: z.object({ value: z.string().nullable(), confidence: z.number() }),
    form: z.object({ value: z.string().nullable(), confidence: z.number() }),
  }).nullable(),
});
export type ScanEvidence = z.infer<typeof evidenceSchema>;

function key() {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) throw new Error('Scan receipts need server-side Supabase configuration');
  return createHash('sha256').update('reflow:scan-receipt:v1:').update(secret).digest();
}

export function photoHash(photo: Uint8Array) {
  return createHash('sha256').update(photo).digest('hex');
}

export function sealScan(evidence: ScanEvidence) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), nonce);
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(evidence), 'utf8'), cipher.final()]);
  return Buffer.concat([nonce, cipher.getAuthTag(), ciphertext]).toString('base64url');
}

export function openScan(receipt: string, patientId: string) {
  try {
    const bytes = Buffer.from(receipt, 'base64url');
    const decipher = createDecipheriv('aes-256-gcm', key(), bytes.subarray(0, 12));
    decipher.setAuthTag(bytes.subarray(12, 28));
    const decrypted = Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]);
    const evidence = evidenceSchema.parse(JSON.parse(decrypted.toString('utf8')));
    return evidence.patientId === patientId ? evidence : null;
  } catch {
    return null;
  }
}
