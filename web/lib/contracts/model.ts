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

export type Medicine = {
  id: MedicineId;
  productId: string | Missing;
  activeIngredient: string | Missing;
  strength: string | Missing;
  form: string | Missing;
  frequency: string | Missing;
  photo: string | Missing;
  matchConfidence: number | Missing;
  tagId: string | Missing;
};

export type Confirmation =
  | { kind: 'confirmed'; medicineId: MedicineId; confirmedAt: UtcTime }
  | { kind: 'unconfirmed'; medicineId: MedicineId; reason: string };

export type RiskAssessment =
  | {
      category: 'low' | 'moderate' | 'high';
      score: number;
      factors: readonly { id: string; points: number }[];
    }
  | { category: 'incomplete'; score: null; reason: string };

export type Plan = { id: string; patientId: string };
export type Dose = { quantity: number; unit: string };
export type RuleSource = { ruleId: string; ruleVersion: string | number };
export type PlanLine =
  | {
      kind: 'scheduled'; medicineId: MedicineId; slot: SlotId; dose: Dose;
      labels: readonly [LabelId, ...LabelId[]]; rule: RuleSource;
    }
  | {
      kind: 'unscheduled'; medicineId: MedicineId;
      slot: null; dose: null; labels: null; reason: string;
    }
  | {
      kind: 'waiting-for-prescriber'; medicineId: MedicineId;
      slot: null; dose: null; labels: readonly ['prescriber', ...LabelId[]];
      reason: string; rule: RuleSource;
    };

type Approval = { pharmacistId: string; licenceNumber: string; approvedAt: UtcTime };
export type PlanVersion = {
  id: string;
  planId: Plan['id'];
  version: number;
  lines: readonly PlanLine[];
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
