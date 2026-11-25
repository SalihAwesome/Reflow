import { z } from 'zod';

export { evaluateBox } from './match-box';

const boxReading = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('matched'), productId: z.string(), receipt: z.string() }),
  z.strictObject({ kind: z.literal('unconfirmed'), receipt: z.string() }),
  z.strictObject({ kind: z.literal('unreadable'), reason: z.enum(['empty-photo', 'upload-failed']) }),
]);
export type BoxReading = z.infer<typeof boxReading>;
export type ReadBox = (photo: Blob, barcode: string | null, codeConflict?: boolean) => Promise<BoxReading>;

export const readBox: ReadBox = async (photo, barcode, codeConflict = false) => {
  if (photo.size === 0) return { kind: 'unreadable', reason: 'empty-photo' };
  const body = new FormData();
  body.set('photo', photo, 'box.jpg');
  if (barcode !== null) body.set('barcode', barcode);
  if (codeConflict) body.set('codeConflict', 'true');
  try {
    const response = await fetch('/api/scan-medicines', { method: 'POST', body });
    if (response.ok) return boxReading.parse(await response.json());
  } catch {
    // Keep the manual search available when the request or its response fails.
  }
  return { kind: 'unreadable', reason: 'upload-failed' };
};
