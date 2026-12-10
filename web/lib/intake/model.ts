import { z } from 'zod';
import { drugCatalog } from '../contracts/drugs';
import { medicineIdSchema } from '../contracts';

const productIds = new Set(drugCatalog.drugs.map(({ id }) => id));
const productId = z.string().refine((id) => productIds.has(id));
const patientEntry = z.string().trim().min(1).nullable();
const selection = z.strictObject({
  productId,
  source: z.enum(['camera', 'manual', 'cache', 'simulation']),
  strength: patientEntry,
  frequency: patientEntry,
});

export const scanInput = z.strictObject({ patientId: z.uuid(), selections: z.array(selection).min(1) });
export const scanIntake = z.object({
  id: z.uuid(),
  selections: z.array(z.object({
    id: medicineIdSchema,
    productId: productId.nullable(),
    strengthEntered: z.boolean().optional(),
    medicine: z.object({
      active_ingredient: z.string().nullable(), strength: z.string().nullable(), form: z.string().nullable(),
      times_per_day: z.int().positive().nullable(),
      frequency_source: z.enum(['patient-entered', 'pharmacist-confirmed']).nullable(),
      photo_path: z.string().nullable(), match_confidence: z.number().nullable(),
      missing_reasons: z.record(z.string(), z.string()),
    }).nullable().optional(),
    confirmation: z.object({
      productId, confirmedAt: z.iso.datetime({ offset: true }),
    }).nullable().optional(),
  })).min(1),
  submitted: z.boolean(),
});
export type ScanIntake = z.infer<typeof scanIntake>;

export const pickedAnswers = z.record(z.string(), z.union([z.string(), z.array(z.string())]));
export const answerInput = z.strictObject({
  intakeId: z.uuid(),
  answers: z.record(z.string(), z.unknown()),
  fastAnyway: z.boolean(),
});

const risk = z.object({
  category: z.enum(['low', 'moderate', 'high', 'incomplete']),
  redFlags: z.array(z.string()),
  fastAnyway: z.boolean(),
});
export type RiskSummary = z.infer<typeof risk>;
export const waitingCase = risk.extend({
  id: z.uuid(),
  status: z.enum(['draft', 'review']),
  // A catalog id resolves to a display name. The reader never receives plan lines.
  medicineProductIds: z.array(productId),
  // Every medicine sent, with null for one the patient could not identify. Older databases omit it.
  medicines: z.array(productId.nullable().catch(null)).optional(),
});
export type WaitingCase = z.infer<typeof waitingCase>;
