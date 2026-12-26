import { z } from 'zod';

export const summarySchema = z.object({
  taken: z.int().nonnegative(),
  notTaken: z.int().nonnegative(),
  alerts: z.int().nonnegative(),
});

const metricsSchema = z.object({
  approvedPlans: z.int().nonnegative(),
  averageReviewMinutes: z.number().nonnegative().nullable(),
  handledAlerts: z.int().nonnegative(),
});

export const periodSchema = z.object({
  firstDay: z.iso.date().nullable(),
  lastDay: z.iso.date().nullable(),
  fake: z.boolean(),
  reason: z.string().nullable(),
  summary: summarySchema.nullable(),
});

export const reportsSchema = z.object({
  metrics: metricsSchema,
  patients: z.array(z.object({
    id: z.uuid(),
    name: z.string(),
    firstDay: z.iso.date(),
    lastDay: z.iso.date(),
    fake: z.boolean(),
    summary: summarySchema,
    versionId: z.uuid().nullable(),
    medicines: z.array(z.object({
      id: z.uuid(),
      // Older databases omit it.
      productId: z.string().nullish(),
      name: z.string(),
      frequency: z.int().positive(),
      unit: z.string(),
      requiresPrescriber: z.boolean(),
      draftRule: z.boolean(),
    })),
  })),
});

export const normalDoseSchema = z.object({
  medicineId: z.uuid(),
  localTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  quantity: z.coerce.number().positive(),
  prescriber: z.string().trim().max(200).nullable(),
});

export type SwitchBackStatus = 'idle' | 'approved' | 'invalid' | 'changed' | 'held' | 'error';
export type RamadanPeriod = z.infer<typeof periodSchema>;
export type PharmacyMetrics = z.infer<typeof metricsSchema>;
export type RamadanSummaryData = z.infer<typeof summarySchema>;
type DbReportPatient = z.infer<typeof reportsSchema>['patients'][number];
export type NormalMedicine = DbReportPatient['medicines'][number] & { wholeDoses: boolean };
export type ReportPatient = Omit<DbReportPatient, 'medicines'> & { medicines: NormalMedicine[] };
