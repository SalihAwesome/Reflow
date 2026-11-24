import { z } from 'zod';
import { bandModeSchema, labelIdSchema, medicineIdSchema, slotIdSchema, utcTimeSchema } from '../contracts';
import type { PlanIssue } from '../engine/plan-check';

export const riskCategory = z.enum(['low', 'moderate', 'high', 'incomplete']);
const versionStatus = z.enum(['draft', 'approved', 'active', 'ended']);
export const queueResponse = z.object({
  staff: z.object({ id: z.uuid(), name: z.string(), licence: z.string() }),
  queue: z.array(z.object({
    id: z.uuid(), name: z.string(), fake: z.boolean(), category: riskCategory, score: z.number().nullable(),
    redFlags: z.array(z.string()), unconfirmed: z.boolean(), status: z.union([versionStatus, z.literal('review')]),
  })),
});
export type QueueResponse = z.infer<typeof queueResponse>;
export type Staff = QueueResponse['staff'];

const utc = z.iso.datetime({ offset: true }).transform((value) => utcTimeSchema.parse(new Date(value).toISOString()));
const signOff = z.object({ pharmacistId: z.string(), pharmacistName: z.string(), signedAt: utc });
const clinicalDraft = { status: z.literal('clinical-draft'), source: z.string() };
const fastingAdvice = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('assessed'), risk: z.enum(['low', 'moderate']), score: z.number() }),
  z.object({
    kind: z.literal('not-advised'), risk: riskCategory, score: z.number().nullable(),
    label: z.literal('not-advised'), templateId: z.string(), signOff: signOff.nullable(),
    fastAnyway: z.object({
      glucoseChecks: z.object({ ...clinicalDraft, from: utc, until: utc, times: z.object({ value: z.null(), reason: z.string() }), templateId: z.string() }),
      bandModes: z.array(bandModeSchema),
      breakFastRules: z.object({ ...clinicalDraft, templateId: z.string() }),
    }).nullable(),
  }),
]);

const frequencySource = z.enum(['patient-entered', 'pharmacist-confirmed']);
const lineKind = z.enum(['scheduled', 'unscheduled', 'waiting-for-prescriber', 'waiting-for-pharmacist']);
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const missing = z.object({ value: z.null(), reason: z.string() });
const fixed = z.object({ kind: z.literal('fixed-clock'), localTime: z.union([hhmm, missing]), timeZone: z.string() });
const beforeMeal = z.object({ kind: z.literal('before-meal'), minutes: z.union([z.int().positive(), missing]) });
const dbLine = z.object({
  id: z.uuid(), medicine_id: medicineIdSchema, kind: lineKind, slot: slotIdSchema.nullable(),
  timing: z.union([fixed, beforeMeal]).nullish().transform((value) => value ?? null),
  dose_quantity: z.number().positive().nullable(), dose_unit: z.string().nullable(),
  labels: z.array(labelIdSchema).nullable(), rule_id: z.string().nullable(), rule_version: z.string().nullable(),
  reason: z.string().nullable(), warning_template_ids: z.array(z.string()), frequency_source: frequencySource.nullable(),
  signed_by: z.uuid().nullable(), signed_by_name: z.string().nullable(), signed_at: utc.nullable(),
  prescriber_name: z.string().nullable(), prescriber_recorded_by: z.uuid().nullable(),
  prescriber_recorded_by_name: z.string().nullable(), prescriber_recorded_at: utc.nullable(), requires_prescriber: z.boolean(),
  medicine_fields: z.object({ strength: z.string().nullable(), frequency: z.number().nullable() }).optional(),
});
const version = z.object({
  id: z.uuid(), status: versionStatus, fasting: fastingAdvice, lines: z.array(dbLine),
  pharmacist_name: z.string().nullable(), licence_number: z.string().nullable(),
  edits: z.array(z.object({
    id: z.uuid(), plan_line_id: z.uuid(), edited_at: utc, note: z.string().nullable(),
    previous_value: dbLine, new_value: dbLine,
  })),
});
export const caseResponse = z.object({
  id: z.uuid(), patientId: z.uuid(), patientName: z.string(), fake: z.boolean(), city: z.string(),
  category: riskCategory, score: z.number().nullable(), riskReason: z.string().nullable(),
  photoCleanup: z.boolean(),
  intake: z.object({ redFlags: z.array(z.string()), windowDate: z.iso.date().nullish(), fastAnyway: z.boolean().optional() }),
  redFlagReview: z.object({ pharmacistName: z.string(), licence: z.string(), reviewedAt: utc }).nullable().default(null),
  newerUnreviewedCase: z.uuid().nullable().default(null), version: version.nullable(),
  factors: z.array(z.object({ id: z.string(), points: z.number() })),
  selections: z.array(z.object({ id: z.uuid(), source: z.string(), strength: z.unknown(), frequency: z.unknown() })),
  medicines: z.array(z.object({
    id: medicineIdSchema, product_id: z.string().nullable(), active_ingredient: z.string().nullable(),
    strength: z.string().nullable(), form: z.string().nullable(), times_per_day: z.int().positive().nullable(),
    frequency_source: frequencySource.nullable(), photo_path: z.string().nullable(), match_confidence: z.number().nullable(),
    missing_reasons: z.record(z.string(), z.string()),
    confirmation: z.object({ product_id: z.string().nullable(), confirmed_at: utc.nullable(), reason: z.string().nullable() }).nullable(),
  })),
});
export type DbCase = z.infer<typeof caseResponse>;
export type DbLine = z.infer<typeof dbLine>;

const schedule = z.object({
  slot: z.union([slotIdSchema, z.literal('fixed-clock')]), clock: hhmm.nullable(), beforeMealMinutes: z.int().positive().nullable(),
  dose: z.number().positive(), unit: z.literal('prescribed-dose'), prescriber: z.string().trim().min(1).max(120).nullable(),
  strength: z.string().trim().min(1).max(120).nullish(), frequency: z.int().positive().max(2_147_483_647).nullish(),
  additional: z.boolean().optional(),
});
const caseTarget = { caseId: z.uuid(), actor: z.uuid(), revision: z.string() };
const common = { ...caseTarget, versionId: z.uuid() };
const onLine = { ...common, lineId: z.uuid() };
export const editInput = z.discriminatedUnion('kind', [
  z.object({ ...onLine, kind: z.literal('sign') }),
  z.object({ ...onLine, kind: z.literal('send') }),
  z.object({ ...onLine, kind: z.literal('note'), note: z.string().trim().min(1).max(2000) }),
  z.object({ ...onLine, kind: z.literal('schedule'), schedule }),
  z.object({ ...common, kind: z.literal('sign-fasting') }),
]);
export const approvalInput = z.object(common);
export const startDraftInput = z.object(caseTarget);
export type StartDraftInput = z.infer<typeof startDraftInput>;
export type EditInput = z.infer<typeof editInput>;
export type ApprovalInput = z.infer<typeof approvalInput>;

export type MedicineReview = {
  id: string; name: string; productId: string | null; strength: string | null; form: string | null;
  frequency: number | null; activeIngredient: string | null; strengthEntered: string | null;
  frequencyEntered: string | null; confirmed: boolean; photo: 'available' | 'missing' | 'removed'; source: string | null;
};
export type ReviewedLine = DbLine & {
  draftRule: boolean; sent: boolean; editable: boolean; missingStrength?: boolean; missingFrequency?: boolean; canAddDose?: boolean;
};
export type ReviewDetail = {
  id: string; patientName: string; fake: boolean; category: z.infer<typeof riskCategory>; score: number | null;
  redFlags: string[]; factors: DbCase['factors']; riskReason: string | null; revision: string;
  redFlagReview: DbCase['redFlagReview']; newerUnreviewedCase: string | null; canStartRedFlagDraft: boolean;
  version: Pick<NonNullable<DbCase['version']>, 'id' | 'status' | 'pharmacist_name' | 'licence_number'> | null;
  medicines: MedicineReview[]; lines: ReviewedLine[]; edits: NonNullable<DbCase['version']>['edits'];
  issues: PlanIssue[]; approvable: boolean; needsFastingSignOff: boolean; missingContext: boolean; photoCleanup: boolean;
};
export type ConsoleState = { kind: 'ready'; detail: ReviewDetail | null } & QueueResponse
  | { kind: 'sign-in' | 'forbidden' | 'unavailable' };
export type ReviewResult = { kind: 'saved' | 'approved' | 'cleanup-pending' | 'blocked' | 'changed' | 'unavailable' };
