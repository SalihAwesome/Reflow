import type { AlertLevel, BandMode, EventType, LabelId, MedicineId, Missing, SlotId, UtcTime } from './index';

export type Language = 'en' | 'ar';
export type Patient = {
  id: string;
  language: Language;
  city: string;
  conditions: readonly string[];
  ageYears: number | Missing;
  weightKg: number | Missing;
  caregiverId: string | Missing;
  consents: readonly { kind: string; granted: boolean; recordedAt: UtcTime }[];
  pharmacyId?: string;
  fake: boolean;
};

// How often the patient takes a medicine, and who gave the number. A frequency the
// patient typed stays "patient-entered" until a pharmacist confirms it (D17).
export type Frequency = { timesPerDay: number; source: 'patient-entered' | 'pharmacist-confirmed' };

export type Medicine = {
  id: MedicineId;
  productId: string | Missing;
  activeIngredient: string | Missing;
  strength: string | Missing;
  form: string | Missing;
  frequency: Frequency | Missing;
  photo: string | Missing;
  matchConfidence: number | Missing;
  tagId: string | Missing;
};

// The engine reads the latest answer per medicine as the last entry in the list,
// because 'unconfirmed' has no time. U11 passes the answers in the order given.
export type Confirmation =
  | { kind: 'confirmed'; medicineId: MedicineId; productId: string; confirmedAt: UtcTime }
  | { kind: 'unconfirmed'; medicineId: MedicineId; reason: string };

export type RiskAssessment =
  | {
      category: 'low' | 'moderate' | 'high';
      score: number;
      factors: readonly { id: string; points: number }[];
    }
  | { category: 'incomplete'; score: null; reason: string };

export type Plan = { id: string; patientId: string };
// A dose is a count of the patient's own prescribed doses, as in "two doses' worth
// at iftar" (unit 'prescribed-dose'). The engine never writes an amount. The pharmacist sets one.
export type Dose = { quantity: number; unit: string };
export type RuleSource = { ruleId: string; ruleVersion: string | number };
// A named pharmacist who resolved a line or the fasting advice.
export type PharmacistSignOff = { pharmacistId: string; pharmacistName: string; signedAt: UtcTime };
// The prescriber's decision on a Prescriber line, recorded by the pharmacist.
export type PrescriberDecision = { prescriberName: string; recordedBy: PharmacistSignOff };
export type UnscheduledReason =
  | 'no-product' | 'not-confirmed' | 'unknown-product' | 'no-rule'
  | 'no-frequency' | 'no-pattern' | 'rule-not-advised';
type BeforeMealTiming = { kind: 'before-meal'; minutes: number | Missing };
export type FixedClockTiming = { kind: 'fixed-clock'; localTime: string | Missing; timeZone: string };
export type PlanLine =
  | ({
      kind: 'scheduled'; medicineId: MedicineId; dose: Dose;
      labels: readonly [LabelId, ...LabelId[]]; rule: RuleSource;
      // Pharmacist-facing warning template ids from the rule.
      warnings: readonly string[];
      frequencySource: Frequency['source'];
      signOff: PharmacistSignOff | null;
      prescriberDecision: PrescriberDecision | null;
    } & ({ slot: SlotId; timing?: BeforeMealTiming } | { slot: null; timing: FixedClockTiming }))
  | {
      // D17: unscheduled, pharmacist decides. No slot, no dose, no label.
      kind: 'unscheduled'; medicineId: MedicineId;
      slot: null; dose: null; labels: null; reason: UnscheduledReason;
    }
  | {
      kind: 'waiting-for-prescriber'; medicineId: MedicineId;
      slot: null; dose: null; labels: readonly ['prescriber', ...LabelId[]];
      reason: 'rule-escalates-to-prescriber'; rule: RuleSource; warnings: readonly string[];
    }
  | {
      kind: 'waiting-for-pharmacist'; medicineId: MedicineId; slot: null; dose: null;
      labels: readonly [LabelId, ...LabelId[]]; rule: RuleSource; warnings: readonly string[];
      timing?: FixedClockTiming;
      reason: 'rule-leaves-timing-to-pharmacist';
    };

// What the plan says about fasting, from the IDF-DAR category. A high or
// incomplete score gives "Fasting not advised. Pharmacist decides."
export type FastAnywaySafety = {
  glucoseChecks: {
    from: UtcTime; until: UtcTime; times: Missing; templateId: string;
    status: 'clinical-draft'; source: string;
  };
  bandModes: readonly BandMode[];
  breakFastRules: { templateId: string; status: 'clinical-draft'; source: string };
};
export type FastingAdvice =
  | { kind: 'assessed'; risk: 'low' | 'moderate'; score: number }
  | {
      kind: 'not-advised'; risk: 'low' | 'moderate' | 'high' | 'incomplete'; score: number | null;
      label: 'not-advised'; templateId: string;
      fastAnyway: FastAnywaySafety | null;
      signOff: PharmacistSignOff | null;
    };

type Approval = { pharmacistId: string; licenceNumber: string; approvedAt: UtcTime };
export type PlanVersion = {
  id: string;
  planId: Plan['id'];
  version: number;
  lines: readonly PlanLine[];
  fasting: FastingAdvice;
} & (
  | { status: 'draft' }
  | { status: 'approved'; approval: Approval }
  | { status: 'active'; approval: Approval; acceptedAt: UtcTime }
  | { status: 'ended'; approval: Approval; acceptedAt: UtcTime; endedAt: UtcTime }
);

export type Rule = {
  id: string;
  drugClass: string;
  logic: unknown;
  source: string;
  version: string | number;
} & (
  | { status: 'verified'; reviewer: string }
  | { status: 'clinical-draft'; reviewer: null; reason: string }
);

type VersionedEvent = { id: string; planVersionId: PlanVersion['id']; occurredAt: UtcTime };
export type DoseLog = VersionedEvent & { doseId: string } & (
  | { status: 'taken'; source: 'tag' | 'patient'; takenAt: UtcTime }
  | { status: 'not-taken'; source: 'patient' }
);
export type BandSummary = VersionedEvent & {
  tremorShare: number;
  tremorMinutes: number;
  heartRate: number | Missing;
  skinConductanceResponses: number;
  activity: number;
  batteryPercent: number;
  simulated: boolean;
};
export type BandEvent = VersionedEvent & {
  type: BandMode | 'doseFired' | 'longBuzz';
  confidence: number;
  features: Readonly<Record<string, number>>;
  simulated: boolean;
};
export type TagEvent = VersionedEvent & {
  tagId: string;
  type: 'pickup' | 'wrongBoxPickup';
};
export type Alert = VersionedEvent & {
  patientId: Patient['id'];
  type: EventType;
  level: AlertLevel;
} & (
  | { status: 'open' }
  | { status: 'closed'; closedAt: UtcTime; closedBy: string }
);
