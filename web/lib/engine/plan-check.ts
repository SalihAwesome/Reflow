import { z } from 'zod';
import planCheckJson from '../../generated/shared/plan-check.json';
import { parseUtcTime, slotIdSchema, topics, type MedicineId, type Missing, type SlotId, type UtcTime } from '../contracts';
import type { Confirmation, Medicine, Patient, PharmacistSignOff, PlanLine, PlanVersion } from '../contracts/model';
import { rulesForAtc } from '../contracts/rules';
import { ruleBook as defaultRuleBook, type DrugRule, type Interaction, type RuleBook } from '../contracts/rules';
import type { FastingWindow } from './index';
import type { RiskScore } from './risk';
import { draftLinesFor, findDrug, planTemplateIds } from './plan';
import { healthQuestions } from './red-flags';

// U15: the whole-plan check. The console runs it on every edit and again before
// approval. A "block" issue stops approval. A "warn" issue is for the pharmacist.

const planCheck = z.strictObject({
  maxTabletsPerSlot: z.strictObject({ status: z.literal('default'), id: z.literal('D6'), value: z.int().positive() }),
  tabletCount: z.strictObject({
    status: z.literal('default'), value: z.literal('one-per-prescribed-dose'), reason: z.string().min(1),
  }),
}).parse(planCheckJson);

export type PlanCheckContext = {
  patient: Pick<Patient, 'fake'>;
  medicines: readonly Medicine[];
  // The day's window and the next day's, for gaps that run into the next day.
  window: FastingWindow;
  nextWindow: FastingWindow;
  // The patient's suhoor meal time from the profile, or null for the D1 fallback.
  suhoorMealTime: UtcTime | null;
  // The patient's real wake time for this night, when the band or the profile gives it.
  wakeTime: UtcTime | Missing;
  // The patient's IDF-DAR score. The plan's fasting advice must match it.
  risk: RiskScore;
  // The patient's answers to "Is this your medicine?", as draftPlan got them, so the
  // check knows which medicines the engine could not place (D17).
  confirmations: readonly Confirmation[];
  // Defaults to rules/interactions.yaml and the compiled rules.
  interactions?: readonly Interaction[];
  ruleBook?: RuleBook;
};

type Base = { severity: 'block' | 'warn'; medicineIds: readonly MedicineId[] };
export type PlanIssue = Base & (
  | { code: 'unscheduled' | 'waiting-for-prescriber' | 'prescriber-decision-missing' | 'needs-pharmacist' | 'patient-entered' }
  | { code: 'unknown-medicine' | 'medicine-missing' | 'rule-mismatch' | 'unscheduled-resolved-unsigned' }
  | { code: 'unsigned-clinical-input'; input: 'health-questions' }
  | { code: 'unknown-slot'; slot: string }
  | { code: 'fasting-not-advised' | 'fasting-advice-mismatch' }
  | { code: 'dose-count'; prescribed: number | null; scheduled: number }
  | { code: 'unsigned-rule' | 'unknown-rule' | 'min-gap-unset'; ruleId: string }
  | { code: 'slot-not-in-rule'; slot: SlotId; ruleId: string }
  | { code: 'food-rule'; slot: SlotId; ruleId: string; food: 'with-meal' | 'empty-stomach' }
  | { code: 'min-gap'; gapMinutes: number; minGapMinutes: number }
  | { code: 'interaction-gap'; interactionId: string; gapMinutes: number; minGapMinutes: number }
  | { code: 'pill-burden'; slot: SlotId; count: number; max: number }
  | { code: 'no-split' | 'suhoor-before-wake' | 'slot-outside-window' | 'invalid-dose'; slot: SlotId; quantity?: number }
  | { code: 'wake-time-unknown'; slot: SlotId }
);
export type PlanCheck = { approvable: boolean; issues: readonly PlanIssue[] };

const minute = 60_000;
const addMinutes = (time: UtcTime, minutes: number): UtcTime =>
  parseUtcTime(new Date(Date.parse(time) + minutes * minute).toISOString().replace(/\.000Z$/, 'Z'));

// The slot times of one window, by D1. Iftar is maghrib. Night is 3 hours after iftar.
// Suhoor is the patient's meal time, or 45 minutes before fajr when they give none.
export function slotTimes(window: FastingWindow, suhoorMealTime: UtcTime | null): Record<SlotId, UtcTime> {
  return {
    iftar: window.maghrib,
    night: addMinutes(window.maghrib, topics.slots.nightOffsetMinutes.value),
    suhoor: suhoorMealTime ?? addMinutes(window.nextFajr, -topics.slots.suhoorFallbackMinutes.value),
  };
}

// A name needs a letter or a digit, so blanks and invisible characters are no name.
const hasName = (text: string) => /[\p{L}\p{N}]/u.test(text);
const named = (signOff: PharmacistSignOff | null) =>
  signOff !== null && hasName(signOff.pharmacistName) && hasName(signOff.pharmacistId);

const reviewLabels = ['adjust', 'prescriber', 'not-advised'] as const;
type Scheduled = Extract<PlanLine, { kind: 'scheduled' }>;

// Approval blocks: each line that needs a named professional before the plan is final.
function approvalIssues(line: PlanLine, rule: DrugRule | undefined, fake: boolean, medicine: Medicine): PlanIssue[] {
  const ids = [line.medicineId];
  if (line.kind === 'unscheduled') return [{ code: 'unscheduled', severity: 'block', medicineIds: ids }];
  const issues: PlanIssue[] = [];
  if (!rule) {
    issues.push({ code: 'unknown-rule', severity: 'block', medicineIds: ids, ruleId: line.rule.ruleId });
  } else if (rule.reviewer === null && !fake) {
    // An unsigned rule gives an approvable line only for a fake patient.
    issues.push({ code: 'unsigned-rule', severity: 'block', medicineIds: ids, ruleId: rule.id });
  }
  if (line.kind === 'waiting-for-prescriber') {
    issues.push({ code: 'waiting-for-prescriber', severity: 'block', medicineIds: ids });
    return issues;
  }
  const decision = line.prescriberDecision;
  // The rule's labels count as well as the line's, so an edit that drops a label
  // does not drop the review it needs.
  const labels = new Set<string>([...line.labels, ...(rule?.labels ?? [])]);
  if (labels.has('prescriber')
    && (decision === null || !hasName(decision.prescriberName) || !named(decision.recordedBy))) {
    issues.push({ code: 'prescriber-decision-missing', severity: 'block', medicineIds: ids });
  }
  if (reviewLabels.some((label) => labels.has(label)) && !named(line.signOff)) {
    issues.push({ code: 'needs-pharmacist', severity: 'block', medicineIds: ids });
  }
  // The medicine's own record decides, not the line's copy.
  const frequency = medicine.frequency;
  const patientEntered = line.frequencySource === 'patient-entered'
    || ('source' in frequency && frequency.source === 'patient-entered');
  if (patientEntered && !named(line.signOff)) {
    issues.push({ code: 'patient-entered', severity: 'block', medicineIds: ids });
  }
  return issues;
}

type Dosed = { line: Scheduled; medicine: Medicine; atc: string | null; rule: DrugRule | undefined };

const gapMinutes = (from: UtcTime, to: UtcTime) => Math.abs(Date.parse(to) - Date.parse(from)) / minute;

// The dose times of a medicine today and tomorrow, so a gap into the next day counts.
function doseTimes(entries: readonly Dosed[], today: Record<SlotId, UtcTime>, tomorrow: Record<SlotId, UtcTime>) {
  return entries.flatMap(({ line }) => [today[line.slot], tomorrow[line.slot]])
    .sort((left, right) => Date.parse(left) - Date.parse(right));
}

function smallestGap(times: readonly UtcTime[]): number {
  let smallest = Infinity;
  for (let index = 1; index < times.length; index += 1) {
    smallest = Math.min(smallest, gapMinutes(times[index - 1], times[index]));
  }
  return smallest;
}

const matches = (atc: string | null, prefixes: readonly string[]) =>
  atc !== null && prefixes.some((prefix) => atc.startsWith(prefix));

export function checkPlan(
  version: Pick<PlanVersion, 'lines' | 'fasting'>,
  context: PlanCheckContext,
): PlanCheck {
  const book = context.ruleBook ?? defaultRuleBook;
  const interactions = context.interactions ?? book.interactions;
  const rules = new Map(book.rules.map((rule) => [rule.id + '@' + rule.version, rule]));
  const ruleOf = (line: Exclude<PlanLine, { kind: 'unscheduled' }>) =>
    rules.get(line.rule.ruleId + '@' + line.rule.ruleVersion);
  const medicines = new Map(context.medicines.map((medicine) => [medicine.id, medicine]));
  const today = slotTimes(context.window, context.suhoorMealTime);
  const tomorrowMeal = context.suhoorMealTime === null ? null : addMinutes(context.suhoorMealTime, 24 * 60);
  const tomorrow = slotTimes(context.nextWindow, tomorrowMeal);
  const issues: PlanIssue[] = [];

  if (version.fasting.kind === 'not-advised' && !named(version.fasting.signOff)) {
    issues.push({ code: 'fasting-not-advised', severity: 'block', medicineIds: [] });
  }
  // An edit cannot change the advice: it must match the score. A high or incomplete
  // score is "not advised", and a low or moderate one is "assessed" with the same score.
  const { risk } = context;
  const advice = version.fasting;
  const adviceMatches = risk.category === 'high' || risk.category === 'incomplete'
    ? advice.kind === 'not-advised' && advice.risk === risk.category && advice.score === risk.score
      && advice.label === 'not-advised' && advice.templateId === planTemplateIds.fastingNotAdvised
    : advice.kind === 'assessed' && advice.risk === risk.category && advice.score === risk.score;
  if (!adviceMatches) issues.push({ code: 'fasting-advice-mismatch', severity: 'block', medicineIds: [] });
  // The score comes from health questions that no pharmacist has signed. Until one
  // does, only a fake patient can get an approvable plan, with or without medicines.
  if (!context.patient.fake && healthQuestions.reviewer === null) {
    issues.push({ code: 'unsigned-clinical-input', severity: 'block', medicineIds: [], input: 'health-questions' });
  }

  const dosed: Dosed[] = [];
  for (const line of version.lines) {
    const medicine = medicines.get(line.medicineId);
    if (!medicine) {
      issues.push({ code: 'unknown-medicine', severity: 'block', medicineIds: [line.medicineId] });
      continue;
    }
    const rule = line.kind === 'unscheduled' ? undefined : ruleOf(line);
    issues.push(...approvalIssues(line, rule, context.patient.fake, medicine));
    const productId = medicine.productId;
    const drug = typeof productId === 'string' ? findDrug(productId) : undefined;
    const ids = [line.medicineId];
    // The line's rule must be the rule for the medicine's ATC code.
    if (rule && !(drug && rulesForAtc(drug.atc.code, book).some((entry) => entry.id === rule.id))) {
      issues.push({ code: 'rule-mismatch', severity: 'block', medicineIds: ids });
    }
    if (line.kind !== 'scheduled') continue;
    if (!(topics.slots.ids as readonly string[]).includes(line.slot)) {
      issues.push({ code: 'unknown-slot', severity: 'block', medicineIds: ids, slot: line.slot });
      continue;
    }
    dosed.push({ line, medicine, atc: drug?.atc.code ?? null, rule });

    const time = today[line.slot];
    const { start, end } = context.window.doseWindow;
    if (Date.parse(time) < Date.parse(start) || Date.parse(time) >= Date.parse(end)) {
      issues.push({ code: 'slot-outside-window', severity: 'block', medicineIds: ids, slot: line.slot });
    }
    if (!Number.isFinite(line.dose.quantity) || line.dose.quantity <= 0) {
      issues.push({ code: 'invalid-dose', severity: 'block', medicineIds: ids, slot: line.slot, quantity: line.dose.quantity });
    }
    if (drug?.noSplit === true && !Number.isInteger(line.dose.quantity)) {
      issues.push({ code: 'no-split', severity: 'block', medicineIds: ids, slot: line.slot, quantity: line.dose.quantity });
    }
    if (line.slot === 'suhoor') {
      const wake = context.wakeTime;
      if (typeof wake === 'string') {
        if (Date.parse(time) < Date.parse(wake)) {
          issues.push({ code: 'suhoor-before-wake', severity: 'block', medicineIds: ids, slot: 'suhoor' });
        }
      } else {
        issues.push({ code: 'wake-time-unknown', severity: 'warn', medicineIds: ids, slot: 'suhoor' });
      }
    }
    if (rule) {
      // The slots are meals except night (D1). A food rule that the slot breaks is a warning.
      const meal = line.slot !== 'night';
      if (typeof rule.food === 'string' && (rule.food === 'with-meal') !== meal) {
        issues.push({ code: 'food-rule', severity: 'warn', medicineIds: ids, slot: line.slot, ruleId: rule.id, food: rule.food });
      }
    }
  }

  // Every medicine keeps a line. Deleting one is a stop, which only the pharmacist
  // decides through the D17 line, never by removing it from the plan.
  for (const medicine of context.medicines) {
    if (!version.lines.some((line) => line.medicineId === medicine.id)) {
      issues.push({ code: 'medicine-missing', severity: 'block', medicineIds: [medicine.id] });
    }
  }

  // A medicine the engine could not place (D17) stays the pharmacist's decision. Any
  // line an edit gives it in place of the D17 line needs a named pharmacist.
  for (const medicine of context.medicines) {
    if (!draftLinesFor(medicine, context.confirmations).some((line) => line.kind === 'unscheduled')) continue;
    const replaced = version.lines.filter((line) => line.medicineId === medicine.id && line.kind !== 'unscheduled');
    if (replaced.some((line) => line.kind !== 'scheduled' || !named(line.signOff))) {
      issues.push({ code: 'unscheduled-resolved-unsigned', severity: 'block', medicineIds: [medicine.id] });
    }
  }

  const byMedicine = new Map<MedicineId, Dosed[]>();
  for (const entry of dosed) byMedicine.set(entry.line.medicineId, [...(byMedicine.get(entry.line.medicineId) ?? []), entry]);

  // Each medicine's slots and quantities must match the rule's pattern for its
  // frequency: each pattern dose's count in its slot or that slot's alternatives,
  // and nothing in any other slot. A difference is a pharmacist's choice, and needs
  // their name on every line of the medicine.
  for (const [medicineId, entries] of byMedicine) {
    const rule = entries[0].rule;
    if (!rule) continue;
    const frequency = entries[0].medicine.frequency;
    const pattern = 'timesPerDay' in frequency
      ? rule.slots.find((entry) => entry.timesPerDay === frequency.timesPerDay) : undefined;
    const groups = (pattern?.doses ?? []).map((dose) => ({
      slot: slotIdSchema.parse(dose.slot),
      slots: [dose.slot, ...(dose.alternatives ?? [])],
      expected: dose.prescribedDoses,
    }));
    const severity = entries.every((entry) => named(entry.line.signOff)) ? 'warn' : 'block';
    const offSlots = new Set<SlotId>();
    for (const { line } of entries) {
      if (!groups.some((group) => group.slots.includes(line.slot))) offSlots.add(line.slot);
    }
    for (const group of groups) {
      const count = entries.filter(({ line }) => group.slots.includes(line.slot))
        .reduce((sum, { line }) => sum + line.dose.quantity, 0);
      if (count !== group.expected) offSlots.add(group.slot);
    }
    for (const slot of topics.slots.ids.filter((id) => offSlots.has(id))) {
      issues.push({ code: 'slot-not-in-rule', severity, medicineIds: [medicineId], slot, ruleId: rule.id });
    }
  }

  // Minimum gaps between doses of one medicine, across slots and into the next day.
  // TODO when a rule first sets minGapHours: one line of quantity 2 is one time here,
  // so a merged dose passes the gap that two lines in the same slot would break.
  // The 3-times-daily metformin pattern puts 2 at iftar, so this needs a decision.
  // A rule moves doses and never changes how many. A count that differs from the
  // frequency is a dose change, which needs a named pharmacist on every line of it.
  for (const [medicineId, entries] of byMedicine) {
    const frequency = entries[0].medicine.frequency;
    const prescribed = 'timesPerDay' in frequency ? frequency.timesPerDay : null;
    const scheduled = entries.reduce((sum, entry) => sum + entry.line.dose.quantity, 0);
    if (scheduled !== prescribed && !entries.every((entry) => named(entry.line.signOff))) {
      issues.push({ code: 'dose-count', severity: 'block', medicineIds: [medicineId], prescribed, scheduled });
    }
  }
  for (const [medicineId, entries] of byMedicine) {
    const rule = entries[0].rule;
    if (!rule) continue;
    if (typeof rule.minGapHours !== 'number') {
      if (entries.length > 1) {
        issues.push({ code: 'min-gap-unset', severity: 'warn', medicineIds: [medicineId], ruleId: rule.id });
      }
      continue;
    }
    const gap = smallestGap(doseTimes(entries, today, tomorrow));
    const minGapMinutes = rule.minGapHours * 60;
    if (gap < minGapMinutes) {
      issues.push({ code: 'min-gap', severity: 'block', medicineIds: [medicineId], gapMinutes: gap, minGapMinutes });
    }
  }

  // Pairs that must be spaced apart, from rules/interactions.yaml. The gap is the
  // smallest between any dose of one and any dose of the other, today or tomorrow.
  for (const pair of interactions) {
    const minGapMinutes = pair.minGapHours * 60;
    const firsts = [...byMedicine].filter(([, entries]) => matches(entries[0].atc, pair.first));
    const seconds = [...byMedicine].filter(([, entries]) => matches(entries[0].atc, pair.second));
    const reported = new Set<string>();
    for (const [firstId, firstEntries] of firsts) {
      for (const [secondId, secondEntries] of seconds) {
        const key = [firstId, secondId].sort().join(' ');
        if (firstId === secondId || reported.has(key)) continue;
        reported.add(key);
        const secondTimes = doseTimes(secondEntries, today, tomorrow);
        const gap = Math.min(...doseTimes(firstEntries, today, tomorrow)
          .flatMap((left) => secondTimes.map((right) => gapMinutes(left, right))));
        if (gap < minGapMinutes) {
          issues.push({
            code: 'interaction-gap', severity: 'block', medicineIds: [firstId, secondId],
            interactionId: pair.id, gapMinutes: gap, minGapMinutes,
          });
        }
      }
    }
  }

  // D6: more than 6 tablets in one slot. Each prescribed dose of a medicine that is
  // not an injection counts as one tablet, the lowest count the data allows.
  for (const slot of topics.slots.ids) {
    const inSlot = dosed.filter((entry) => entry.line.slot === slot && !isInjection(entry.medicine));
    const count = inSlot.reduce((sum, entry) => sum + entry.line.dose.quantity, 0);
    if (count > planCheck.maxTabletsPerSlot.value) {
      issues.push({
        code: 'pill-burden', severity: 'warn', slot, count, max: planCheck.maxTabletsPerSlot.value,
        medicineIds: [...new Set(inSlot.map((entry) => entry.line.medicineId))],
      });
    }
  }

  return { approvable: !issues.some((issue) => issue.severity === 'block'), issues };
}

function isInjection(medicine: Medicine): boolean {
  const productId = medicine.productId;
  const drug = typeof productId === 'string' ? findDrug(productId) : undefined;
  return drug?.specialHandling.injection.value === true;
}
