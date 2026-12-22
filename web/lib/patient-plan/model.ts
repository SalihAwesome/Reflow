import { z } from 'zod';
import { slotIdSchema } from '../contracts';
import { periodSchema } from '../ramadan/model';

// The catalog stores ingredients in lower case.
export const medicineNameSchema = z.string().min(1).transform((name) => name.charAt(0).toUpperCase() + name.slice(1));

const commonLine = {
  id: z.uuid(),
  medicineId: z.uuid(),
  name: medicineNameSchema,
  productId: z.string().nullable().optional(),
  photo: z.boolean(),
};

const earlyDose = z.object({ kind: z.literal('before-meal'), minutes: z.int().positive() });
const fixedDose = z.object({
  kind: z.literal('fixed-clock'),
  localTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  timeZone: z.string(),
});
export const patientLineSchema = z.union([
  z.object({
    ...commonLine, kind: z.literal('scheduled'), quantity: z.number().positive(), unit: z.string(),
  }).and(z.union([
    z.object({ slot: slotIdSchema, timing: earlyDose.nullable() }),
    z.object({ slot: z.null(), timing: fixedDose }),
  ])),
  z.object({
    ...commonLine, kind: z.enum(['waiting-for-prescriber', 'waiting-for-pharmacist', 'unscheduled']),
  }),
]);

export const patientPlanSchema = z.object({
  id: z.uuid(), version: z.int().positive(), pharmacist: z.string().min(1),
  lines: z.array(patientLineSchema),
  scheduleKind: z.enum(['ramadan', 'normal']).optional(),
});

export const patientPlanStateSchema = z.object({
  patientId: z.uuid(), city: z.string(), fake: z.boolean(),
  ramadan: periodSchema.nullable().optional(),
  active: patientPlanSchema.nullable(), approved: patientPlanSchema.nullable(),
  // True when an approved version waits for the pharmacy to check a later red flag. Older databases omit it.
  reviewHold: z.boolean().optional(),
});

export type PatientPlan = z.infer<typeof patientPlanSchema>;
export type PatientLine = z.infer<typeof patientLineSchema>;
export type PatientPlanState = z.infer<typeof patientPlanStateSchema>;
