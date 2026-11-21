import { z } from 'zod';
import seed from '../../generated/seed/fake-reading.json';
import type { Confirmation, Medicine } from '../contracts/model';

type BoxField = { value: string; confidence: number };
export type BoxReading =
  | { kind: 'unreadable'; reason: string; fake: boolean }
  | {
      kind: 'read';
      fake: boolean;
      fields: { brand: BoxField; activeIngredient: BoxField; strength: BoxField; form: BoxField };
      match?: { medicine: Medicine; confirmation: Confirmation };
    };
export type ReadBox = (photo: Blob, barcode: string | null) => Promise<BoxReading>;

const fixture = z.strictObject({
  fake: z.literal(true),
  kind: z.literal('unreadable'),
  reason: z.string().min(1),
});

export const readBox: ReadBox = async () => fixture.parse(seed);
