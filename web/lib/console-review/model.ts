import { z } from 'zod';
import { bandModeSchema, labelIdSchema, medicineIdSchema, slotIdSchema, utcTimeSchema } from '../contracts';
import type { PlanIssue } from '../engine/plan-check';
import { medicineNameSchema } from '../patient-plan/model';

export const riskCategory = z.enum(['low', 'moderate', 'high', 'incomplete']);
const versionStatus = z.enum(['draft', 'approved', 'active', 'ended']);
export const queueResponse = z.object({
  staff: z.object({ id: z.uuid(), name: z.string(), licence: z.string() }),
  queue: z.array(z.object({
    id: z.uuid(), name: z.string(), fake: z.boolean(), category: riskCategory, score: z.number().nullable(),
    redFlags: z.array(z.string()), unconfirmed: z.boolean(), status: z.union([versionStatus, z.literal('review')]),
    submittedAt: z.string().optional(), medicineCount: z.number().optional(), newerCase: z.boolean().optional(),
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
  medicine_fields: z.object({
    product: z.string().nullish(), strength: z.string().nullable(), frequency: z.number().nullable(), evidence: z.string().nullish(),
  }).optional(),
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
  // The other request with red flags to review first. Despite the name it can be older than this one.
  newerRedFlagCase: z.uuid().nullable().default(null), laterCase: z.uuid().nullable().default(null), superseded: z.boolean().default(false), version: version.nullable(),
  profile: z.object({
    age: z.number().nullable(), weightKg: z.number().nullable(), sex: z.enum(['female', 'male']).nullish(), submittedAt: z.string(),
  }).nullable().default(null),
  factors: z.array(z.object({ id: z.string(), points: z.number() })),
  selections: z.array(z.object({
    id: z.uuid(), source: z.string(), strength: z.unknown(), frequency: z.unknown(),
    answer: z.string().nullish(), productId: z.unknown(),
  })),
  medicines: z.array(z.object({
    id: medicineIdSchema, product_id: z.string().nullable(), active_ingredient: z.string().nullable(),
    strength: z.string().nullable(), form: z.string().nullable(), times_per_day: z.int().positive().nullable(),
    frequency_source: frequencySource.nullable(), photo_path: z.string().nullable(), match_confidence: z.number().nullable(),
    missing_reasons: z.record(z.string(), z.string()),
    confirmation: z.object({
      product_id: z.string().nullable(), confirmed_at: utc.nullable(), reason: z.string().nullable(),
      confirmed_by: z.uuid().nullish(), evidence: z.string().nullish(), evidence_note: z.string().nullish(),
    }).nullable(),
    inUse: z.boolean().default(false),
  })),
});
export type DbCase = z.infer<typeof caseResponse>;
export type DbLine = z.infer<typeof dbLine>;

export const evidenceKinds = ['box-photo', 'box-seen', 'patient', 'prescriber'] as const;
const strength = z.string().trim().min(1).max(120);
const frequency = z.int().positive().max(24);
const schedule = z.object({
  slot: z.union([slotIdSchema, z.literal('fixed-clock')]), clock: hhmm.nullable(), beforeMealMinutes: z.int().positive().nullable(),
  dose: z.number().positive(), unit: z.literal('prescribed-dose'), prescriber: z.string().trim().min(1).max(120).nullable(),
  strength: strength.nullish(), frequency: frequency.nullish(),
  additional: z.boolean().optional(),
});
const caseTarget = { caseId: z.uuid(), actor: z.uuid(), revision: z.string(), versionId: z.uuid().optional() };
const common = { ...caseTarget, versionId: z.uuid() };
const onLine = { ...common, lineId: z.uuid() };
export const editInput = z.discriminatedUnion('kind', [
  z.object({ ...common, kind: z.literal('sign'), lineIds: z.array(z.uuid()).min(1).max(24), strength: strength.nullish() }),
  z.object({
    ...common, kind: z.literal('identify'), medicineId: z.uuid(), productId: z.string().min(1), strength, frequency,
    evidence: z.enum(evidenceKinds), note: z.string().trim().min(1).max(2000).nullable(),
  }),
  z.object({ ...onLine, kind: z.literal('send') }),
  z.object({ ...onLine, kind: z.literal('note'), note: z.string().trim().min(1).max(2000) }),
  z.object({ ...onLine, kind: z.literal('schedule'), schedule }),
  z.object({ ...common, kind: z.literal('sign-fasting') }),
]);
// `leftOut` is the list of stopped medicines that the pharmacist checked.
export const approvalInput = z.object({ ...common, leftOut: z.array(z.string()) });
export const startDraftInput = z.object(caseTarget);
export type StartDraftInput = z.infer<typeof startDraftInput>;
export type EditInput = z.infer<typeof editInput>;
export type ApprovalInput = z.infer<typeof approvalInput>;
export type ReviewTarget = Omit<ApprovalInput, 'leftOut'>;

export type BlockerCode = PlanIssue['code'] | 'newer-red-flags' | 'superseded' | 'red-flags-unreviewed' | 'no-lines'
  | 'no-timetable' | 'plan-unreadable' | 'confirm-medicine' | 'missing-strength' | 'missing-frequency' | 'no-rule' | 'unsupported-unit';
// What clears a blocker. 'system' means nobody can clear it on this screen.
export type Remedy = 'sign' | 'identify' | 'timing' | 'prescriber' | 'fasting' | 'red-flags' | 'newer-case' | 'system';
export type Finding = { code: BlockerCode; medicineIds: readonly string[]; remedy: Remedy };
export type TimingChoice = { value: 'suhoor' | 'iftar' | 'night' | 'fixed-clock'; beforeMeal: boolean; usual: boolean };

export type ReviewedLine = DbLine & {
  draftRule: boolean; sent: boolean; timings: TimingChoice[]; singleDose: boolean; remainingDoses: number;
};
export type MedicineReview = {
  id: string; name: string; productId: string | null; strength: string | null; form: string | null;
  frequency: number | null; activeIngredient: string | null; strengthEntered: string | null; frequencyEntered: string | null;
  confirmed: boolean; photo: 'available' | 'missing' | 'removed'; source: string | null;
  rejected: boolean; suggestedProduct: string | null; checkedBy: { evidence: string; note: string | null } | null;
  canIdentify: boolean; signTogether: string[];
  lines: ReviewedLine[]; blockers: Finding[]; warnings: Finding[];
};
export type ReviewDetail = {
  id: string; patientName: string; fake: boolean; category: z.infer<typeof riskCategory>; score: number | null;
  profile: DbCase['profile']; redFlags: string[]; factors: DbCase['factors']; riskReason: string | null; revision: string;
  redFlagReview: DbCase['redFlagReview']; newerRedFlagCase: string | null; laterCase: string | null;
  version: Pick<NonNullable<DbCase['version']>, 'id' | 'status' | 'pharmacist_name' | 'licence_number'> | null;
  medicines: MedicineReview[]; edits: NonNullable<DbCase['version']>['edits'];
  // Findings that belong to the case and to no single medicine.
  blockers: Finding[]; warnings: Finding[];
  approvable: boolean; canStartRedFlagDraft: boolean; photoCleanup: boolean;
  products: { id: string; name: string }[];
  // In the active plan, but not in this request.
  leftOut: string[];
};
export const currentMedicines = z.array(z.object({
  productId: z.string().nullable(), name: medicineNameSchema, strength: z.string().nullable(), timesPerDay: z.int().nullable(),
}));
export type CurrentMedicine = z.infer<typeof currentMedicines>[number];
export type ConsoleState = { kind: 'ready'; detail: ReviewDetail | null } & QueueResponse
  | { kind: 'sign-in' | 'forbidden' | 'unavailable' };
export type ReviewResult =
  | { kind: 'saved' | 'approved' | 'cleanup-pending' | 'changed' | 'signed-out' | 'unavailable' }
  | { kind: 'blocked'; reasons?: BlockerCode[] };

// A dose the rule left open, or one saved with a time the rule refuses, has no usable time yet.
export function hasAllowedTime({ kind, slot, timing, timings, dose_unit }: ReviewedLine) {
  const beforeMeal = timing?.kind === 'before-meal';
  const complete = beforeMeal ? typeof timing.minutes === 'number' : !!slot || typeof timing?.localTime === 'string';
  return kind === 'scheduled' && dose_unit === 'prescribed-dose' && complete
    && timings.some((choice) => choice.value === (slot ?? 'fixed-clock') && choice.beforeMeal === beforeMeal);
}

export function signableAlone(line: ReviewedLine, medicine: MedicineReview) {
  return !line.signed_by && medicine.signTogether.length === 0
    && !medicine.blockers.some(({ code }) => code === 'confirm-medicine' || code === 'missing-frequency');
}

export function mustIdentify(medicine: MedicineReview) {
  return medicine.canIdentify && medicine.blockers.some(({ remedy }) => remedy === 'identify');
}

export function medicineProgress(medicine: MedicineReview) {
  if (medicine.blockers.length === 0) return 'done';
  const onlyDoctor = medicine.blockers.every(({ remedy }) => remedy === 'prescriber');
  return onlyDoctor && medicine.lines.some(({ sent }) => sent) ? 'waiting' : 'todo';
}
