import { z } from 'zod';

export const doseUpdateSchema = z.strictObject({
  versionId: z.uuid(),
  lineId: z.uuid(),
  scheduledAt: z.iso.datetime(),
  status: z.enum(['taken', 'not-taken', 'cleared']),
});

const dayMs = 24 * 60 * 60 * 1_000;

// A dose the patient recorded, as the phone sends it. It can wait on the phone for days, so it says how long ago that was.
export const doseSendSchema = doseUpdateSchema.extend({ patientId: z.uuid(), agoMs: z.int().min(0) });
export const doseSendLimitMs = 7 * dayMs;

export const doseLogSchema = z.array(z.object({
  dose_id: z.string(),
  status: z.enum(['pending', 'taken', 'not-taken']),
  taken_at: z.iso.datetime({ offset: true }).nullable().transform((time) => time && new Date(time).toISOString()),
}));

export type DoseLogEntry = z.infer<typeof doseLogSchema>[number];
export type DoseUpdate = z.infer<typeof doseUpdateSchema>;
export type DoseSend = z.infer<typeof doseSendSchema>;

// Match the dose occurrence ID used by U23 notifications.
export async function doseOccurrenceId(lineId: string, at: number) {
  const input = new TextEncoder().encode(lineId + '/' + new Date(at).toISOString());
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', input)).slice(0, 16);
  hash[6] = (hash[6] & 0x0f) | 0x80;
  hash[8] = (hash[8] & 0x3f) | 0x80;
  const hex = Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}
