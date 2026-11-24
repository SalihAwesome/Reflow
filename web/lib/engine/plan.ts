import { labelIdSchema, slotIdSchema, topics, type BandMode, type LabelId } from '../contracts';
import { drugCatalog, type Drug } from '../contracts/drugs';
import type {
  Confirmation, FastAnywaySafety, FastingAdvice, Medicine, Patient, PlanLine,
} from '../contracts/model';
import { rulesForAtc, rulesForMedicine, type DrugRule } from '../contracts/rules';
import { timetableTimeZone } from './fasting-window';
import type { FastingWindow } from './index';
import type { RiskScore } from './risk';

// U15: the plan engine. A pure function: no clock, no random, no network. The same
// inputs always give the same plan. Every rule it applies is a clinical draft from
// rules/, and every line keeps its rule id and version so a pharmacist sees why.

// Patient and console text for the plan comes from these template ids (U14 writes them).
export const planTemplateIds = {
  fastingNotAdvised: 'plan.fasting-not-advised',
  glucoseChecks: 'plan.fast-anyway.glucose-checks',
  breakFastRules: 'plan.fast-anyway.break-fast-rules',
} as const;

export type DraftContext = {
  // The patient's answers to "Is this your medicine?" (U11). Only a medicine with a
  // confirmed row for its exact product is planned.
  confirmations: readonly Confirmation[];
  risk: RiskScore;
  hasRedFlags?: boolean;
  // The patient chose to fast although fasting is not advised.
  fastAnyway: boolean;
};
export type DraftPlan = {
  status: 'draft';
  fake: boolean;
  lines: readonly PlanLine[];
  fasting: FastingAdvice;
};

const doseUnit = 'prescribed-dose';
const drugs = new Map(drugCatalog.drugs.map((drug) => [drug.id, drug]));
export const findDrug = (productId: string): Drug | undefined => drugs.get(productId);

// A rule's drug class, in the class names of shared/band-modes.json (D18). A class
// with no band mode of its own is listed in noBandClass. A test fails on a rule
// class that is in neither, so a new class (U16) cannot silently get no modes.
export const bandClasses: Readonly<Record<string, keyof typeof topics.band.classModes.value>> = {
  basalInsulin: 'insulin',
  premixedInsulin: 'insulin',
  bolusInsulin: 'insulin',
  sulfonylurea: 'sulfonylurea',
  betaBlocker: 'betaBlocker',
  levodopa: 'levodopa',
  antiepilepticTwiceDaily: 'antiepileptic',
  antiepilepticFrequent: 'antiepileptic',
};
export const noBandClass: ReadonlySet<string> = new Set([
  'metformin', 'sglt2Inhibitor', 'dpp4Inhibitor', 'diuretic', 'bloodPressure', 'statin',
  'levothyroxine', 'protonPumpInhibitor', 'paracetamol', 'nsaid', 'warfarin',
]);

type Placement =
  | { kind: 'unscheduled'; reason: Extract<PlanLine, { kind: 'unscheduled' }>['reason']; drug?: Drug }
  | { kind: 'rule'; drug: Drug; rule: DrugRule };

// Which rule applies to a medicine, or why none does. Missing data stays missing:
// the line becomes "unscheduled, pharmacist decides" (D17).
function placement(medicine: Medicine, confirmations: readonly Confirmation[]): Placement {
  const productId = medicine.productId;
  if (typeof productId !== 'string') return { kind: 'unscheduled', reason: 'no-product' };
  // The confirmation names the exact product, so it confirms identity and strength (U11).
  // The patient's latest answer counts, so "not my medicine" after "yes" revokes it.
  const latest = confirmations.filter((entry) => entry.medicineId === medicine.id).at(-1);
  const confirmed = latest?.kind === 'confirmed' && latest.productId === productId;
  if (!confirmed) return { kind: 'unscheduled', reason: 'not-confirmed' };
  const drug = findDrug(productId);
  if (!drug) return { kind: 'unscheduled', reason: 'unknown-product' };
  const count = 'timesPerDay' in medicine.frequency ? medicine.frequency.timesPerDay : undefined;
  const [rule] = rulesForMedicine(drug.atc.code, count);
  if (!rule) {
    if (rulesForAtc(drug.atc.code).length === 0) return { kind: 'unscheduled', reason: 'no-rule' };
    return { kind: 'unscheduled', reason: count === undefined ? 'no-frequency' : 'no-pattern', drug };
  }
  return { kind: 'rule', drug, rule };
}

// The rule's pharmacist warnings that apply to this drug in this slot.
export function warningsFor(rule: DrugRule, drug: Drug, slot: string | null): string[] {
  return rule.warnings.filter(({ when }) => {
    if (when === 'always') return true;
    if ('slot' in when) return when.slot === slot;
    return when.atcCodes.includes(drug.atc.code);
  }).map((entry) => entry.templateId);
}

// The lines the engine drafts for one medicine. checkPlan reads them to know which
// medicines got the D17 line.
export function draftLinesFor(medicine: Medicine, confirmations: readonly Confirmation[], window: FastingWindow): PlanLine[] {
  const found = placement(medicine, confirmations);
  if (found.kind === 'unscheduled') {
    return [{ kind: 'unscheduled', medicineId: medicine.id, slot: null, dose: null, labels: null, reason: found.reason }];
  }
  const { drug, rule } = found;
  // rules/ is checked against the same ids at build time. Parsing here gives them their types.
  const labels: LabelId[] = rule.labels.map((label) => labelIdSchema.parse(label));
  const [first, ...rest] = labels;
  const source = { ruleId: rule.id, ruleVersion: rule.version };

  // A Prescriber line waits for the doctor with no slot. Sending it does not schedule it.
  if (labels.includes('prescriber')) {
    return [{
      kind: 'waiting-for-prescriber', medicineId: medicine.id, slot: null, dose: null,
      labels: ['prescriber', ...labels.filter((label) => label !== 'prescriber')],
      reason: 'rule-escalates-to-prescriber', rule: source, warnings: warningsFor(rule, drug, null),
    }];
  }
  if (rule.pharmacistTiming) {
    return [{
      kind: 'waiting-for-pharmacist', medicineId: medicine.id, slot: null, dose: null,
      labels: [first, ...rest], rule: source, warnings: warningsFor(rule, drug, null),
      reason: 'rule-leaves-timing-to-pharmacist',
      ...(rule.pharmacistTiming === 'fixed-clock' && { timing: {
        kind: 'fixed-clock', timeZone: timetableTimeZone(window.city),
        localTime: { value: null, reason: 'The pharmacist sets the fixed clock time.' },
      } }),
    }];
  }
  if (rule.slots.length === 0) {
    return [{ kind: 'unscheduled', medicineId: medicine.id, slot: null, dose: null, labels: null, reason: 'rule-not-advised' }];
  }

  const frequency = medicine.frequency;
  if (!('timesPerDay' in frequency)) {
    return [{ kind: 'unscheduled', medicineId: medicine.id, slot: null, dose: null, labels: null, reason: 'no-frequency' }];
  }
  const pattern = rule.slots.find((entry) => entry.timesPerDay === frequency.timesPerDay);
  if (!pattern) {
    return [{ kind: 'unscheduled', medicineId: medicine.id, slot: null, dose: null, labels: null, reason: 'no-pattern' }];
  }
  return pattern.doses.map((entry): PlanLine => ({
    kind: 'scheduled',
    medicineId: medicine.id,
    slot: slotIdSchema.parse(entry.slot),
    dose: { quantity: entry.prescribedDoses, unit: doseUnit },
    labels: [first, ...rest],
    ...(entry.beforeMeal && { timing: { kind: 'before-meal', minutes: entry.beforeMeal } }),
    rule: source,
    warnings: warningsFor(rule, drug, entry.slot),
    frequencySource: frequency.source,
    signOff: null,
    prescriberDecision: null,
  }));
}

// The band modes for the plan: the modes every patient gets, then the modes of each
// medicine's class (D18), in a fixed order with no repeats.
export function bandModesFor(medicines: readonly Medicine[], confirmations: readonly Confirmation[]): BandMode[] {
  const modes: BandMode[] = [...topics.band.alwaysOn.value];
  for (const medicine of medicines) {
    const found = placement(medicine, confirmations);
    if (!found.drug) continue;
    // Frequency can prevent scheduling, while monitoring still follows the confirmed ATC class (D18).
    for (const rule of rulesForAtc(found.drug.atc.code)) {
      const bandClass = bandClasses[rule.drugClass];
      if (bandClass === undefined) continue;
      for (const mode of topics.band.classModes.value[bandClass]) {
        if (!modes.includes(mode)) modes.push(mode);
      }
    }
  }
  return modes;
}

const safetySource = 'docs/project-brief.md, Patient app, Key safety features: "Glucose check times" and "A safer path for patients who fast anyway"';

export function fastAnywaySafety(
  medicines: readonly Medicine[], confirmations: readonly Confirmation[], window: FastingWindow,
): FastAnywaySafety {
  return {
    // Across the fasting day, from fajr to maghrib. No source in the repo gives the
    // check times, so none is written: the pharmacist sets them.
    glucoseChecks: {
      from: window.fajr,
      until: window.maghrib,
      times: {
        value: null,
        reason: 'No reviewed source gives the glucose check times. The pharmacist sets them.',
      },
      templateId: planTemplateIds.glucoseChecks,
      status: 'clinical-draft',
      source: safetySource,
    },
    bandModes: bandModesFor(medicines, confirmations),
    breakFastRules: {
      templateId: planTemplateIds.breakFastRules,
      status: 'clinical-draft',
      source: 'docs/project-brief.md, Patient app, Key safety features: "Break your fast" screen',
    },
  };
}

function fastingAdvice(
  context: DraftContext, medicines: readonly Medicine[], window: FastingWindow,
): FastingAdvice {
  const { risk } = context;
  if (!context.hasRedFlags && (risk.category === 'low' || risk.category === 'moderate')) {
    return { kind: 'assessed', risk: risk.category, score: risk.score };
  }
  // A high score or "incomplete" gives "Fasting not advised. Pharmacist decides."
  return {
    kind: 'not-advised',
    risk: risk.category,
    score: risk.score,
    label: 'not-advised',
    templateId: planTemplateIds.fastingNotAdvised,
    fastAnyway: context.fastAnyway && !context.hasRedFlags ? fastAnywaySafety(medicines, context.confirmations, window) : null,
    signOff: null,
  };
}

// Drafts the plan for one day's window. Every line needs a pharmacist before the
// patient sees a time or a dose. Drafting is allowed for any patient: approval of a
// line from an unsigned rule is blocked by checkPlan unless the patient is fake.
export function draftPlan(
  patient: Pick<Patient, 'fake'>,
  medicines: readonly Medicine[],
  window: FastingWindow,
  context: DraftContext,
): DraftPlan {
  return {
    status: 'draft',
    fake: patient.fake,
    lines: medicines.flatMap((medicine) => draftLinesFor(medicine, context.confirmations, window)),
    fasting: fastingAdvice(context, medicines, window),
  };
}
