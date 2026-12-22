import { demoDay } from '../clock/handlers';
import { labelIdSchema, type UtcTime } from '../contracts';
import type { Confirmation, Medicine, PharmacistSignOff, PlanLine, UnscheduledReason } from '../contracts/model';
import { drugCatalog } from '../contracts/drugs';
import { ruleBook, rulesForAtc, rulesForMedicine, type DrugRule } from '../contracts/rules';
import { fastingWindow, timetableTimeZone } from '../engine/fasting-window';
import { bandModesFor, draftLinesFor, draftPlan, fastAnywaySafety, findDrug, warningsFor } from '../engine/plan';
import { checkPlan, type PlanIssue } from '../engine/plan-check';
import type { RiskScore } from '../engine/risk';
import type { BlockerCode, CurrentMedicine, DbCase, DbLine, EditInput, Finding, Remedy, ReviewDetail, ReviewedLine, TimingChoice } from './model';

export const sentToPrescriber = 'Sent to prescriber';
export const photoDeleted = 'Photo removed from the medicine after pharmacist approval';
const unscheduledReasons = new Set<UnscheduledReason>([
  'no-product', 'not-confirmed', 'unknown-product', 'no-rule', 'no-frequency', 'no-pattern', 'rule-not-advised',
]);
function isUnscheduledReason(value: string): value is UnscheduledReason {
  return [...unscheduledReasons].some((reason) => reason === value);
}

function signature(id: string | null, name: string | null, date: UtcTime | null): PharmacistSignOff | null {
  return id && name && date ? { pharmacistId: id, pharmacistName: name, signedAt: date } : null;
}

function decodeLine(line: DbLine): PlanLine | null {
  const medicineId = line.medicine_id;
  if (line.kind === 'unscheduled') {
    return line.reason && isUnscheduledReason(line.reason)
      ? { kind: line.kind, medicineId, slot: null, dose: null, labels: null, reason: line.reason } : null;
  }
  const [first, ...rest] = line.labels ?? [];
  if (!line.rule_id || !line.rule_version || !first) return null;
  const rule = { ruleId: line.rule_id, ruleVersion: line.rule_version };
  const warnings = line.warning_template_ids;
  const labels: [typeof first, ...typeof rest] = [first, ...rest];
  if (line.kind === 'waiting-for-prescriber') {
    return first === 'prescriber' ? {
      kind: line.kind, medicineId, slot: null, dose: null, labels: [first, ...rest],
      reason: 'rule-escalates-to-prescriber', rule, warnings,
    } : null;
  }
  if (line.kind === 'waiting-for-pharmacist') {
    return { kind: line.kind, medicineId, slot: null, dose: null, labels, rule, warnings,
      reason: 'rule-leaves-timing-to-pharmacist', timing: line.timing?.kind === 'fixed-clock' ? line.timing : undefined };
  }
  if (!line.dose_quantity || !line.dose_unit || !line.frequency_source) return null;
  const recordedBy = signature(line.prescriber_recorded_by, line.prescriber_recorded_by_name, line.prescriber_recorded_at);
  const prescriberDecision = line.prescriber_name && recordedBy ? { prescriberName: line.prescriber_name, recordedBy } : null;
  const dosed = {
    kind: 'scheduled' as const, medicineId, labels, rule, warnings,
    dose: { quantity: line.dose_quantity, unit: line.dose_unit }, frequencySource: line.frequency_source,
    signOff: signature(line.signed_by, line.signed_by_name, line.signed_at), prescriberDecision,
  };
  if (line.slot !== null && line.timing?.kind !== 'fixed-clock') {
    return { ...dosed, slot: line.slot, timing: line.timing ?? undefined };
  }
  return line.slot === null && line.timing?.kind === 'fixed-clock' ? { ...dosed, slot: null, timing: line.timing } : null;
}

type MedicineRow = DbCase['medicines'][number];

function medicineForCheck(row: MedicineRow): Medicine {
  const value = <T>(data: T | null, key: string) => data ?? { value: null, reason: row.missing_reasons[key] ?? 'Not recorded' };
  const frequency = row.times_per_day && row.frequency_source
    ? { timesPerDay: row.times_per_day, source: row.frequency_source } : null;
  return {
    id: row.id, productId: value(row.product_id, 'product_id'), activeIngredient: value(row.active_ingredient, 'active_ingredient'),
    strength: value(row.strength, 'strength'), form: value(row.form, 'form'), frequency: value(frequency, 'frequency'),
    photo: value(row.photo_path, 'photo'), matchConfidence: value(row.match_confidence, 'match_confidence'),
  };
}

function confirmationForCheck(row: MedicineRow): Confirmation[] {
  const value = row.confirmation;
  if (!value) return [];
  if (value.product_id && value.confirmed_at) {
    return [{ kind: 'confirmed', medicineId: row.id, productId: value.product_id, confirmedAt: value.confirmed_at }];
  }
  return [{ kind: 'unconfirmed', medicineId: row.id, reason: value.reason ?? 'No confirmed product' }];
}

function hasProductConfirmation(row: MedicineRow) {
  return !!(row.product_id && row.confirmation?.product_id === row.product_id && row.confirmation.confirmed_at);
}

function confirmed(row: MedicineRow) {
  return hasProductConfirmation(row) && !!(row.strength && row.times_per_day && row.frequency_source);
}

function engineContext(data: DbCase) {
  const date = data.intake.windowDate ?? (data.fake ? demoDay.date : null);
  if (!date) return null;
  const factors = data.factors.map((factor) => ({ ...factor, answers: [] }));
  let risk: RiskScore;
  if (data.category === 'incomplete') {
    risk = { category: data.category, score: null, reason: data.riskReason ?? 'Assessment incomplete', factors, missing: [] };
  } else {
    if (data.score === null) return null;
    risk = { category: data.category, score: data.score, factors };
  }
  try {
    return {
      date, risk, window: fastingWindow(data.city, date), medicines: data.medicines.map(medicineForCheck),
      confirmations: data.medicines.flatMap(confirmationForCheck), hasRedFlags: data.intake.redFlags.length > 0,
    };
  } catch {
    return null;
  }
}

export function checkedPlan(data: DbCase) {
  const version = data.version;
  const context = engineContext(data);
  if (!version || !context) return null;
  const lines = version.lines.map(decodeLine);
  if (lines.some((line) => line === null)) return null;
  try {
    const tomorrow = new Date(context.date + 'T00:00:00Z');
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
    const check = checkPlan({ lines: lines.filter((line) => line !== null), fasting: version.fasting }, {
      ...context, patient: data, fastAnyway: data.intake.fastAnyway, suhoorMealTime: null,
      nextWindow: fastingWindow(data.city, tomorrow.toISOString().slice(0, 10)),
      wakeTime: { value: null, reason: 'Wake time is not recorded in this intake' },
    });
    const stored = version.fasting.kind === 'not-advised' ? version.fasting.fastAnyway?.bandModes : undefined;
    if (!stored) return check;
    const expected = bandModesFor(context.medicines, context.confirmations);
    if (expected.length === stored.length && expected.every((mode) => stored.includes(mode))) return check;
    const issue: PlanIssue = { code: 'band-modes-mismatch', severity: 'block', medicineIds: [] };
    return { ...check, approvable: false, issues: [...check.issues, issue] };
  } catch {
    return null;
  }
}

export function reviewedRedFlagDraft(data: DbCase) {
  if (data.version || data.redFlagReview || data.intake.redFlags.length === 0) return null;
  const context = engineContext(data);
  if (!context) return null;
  const draft = draftPlan(data, context.medicines, context.window, { ...context, fastAnyway: false });
  const usedRules = new Set(draft.lines.flatMap((line) => line.kind === 'unscheduled'
    ? [] : [line.rule.ruleId + '@' + line.rule.ruleVersion]));
  const rules = ruleBook.rules.filter((rule) => usedRules.has(rule.id + '@' + rule.version));
  return { draft, rules };
}

export function refreshedFastAnywaySafety(data: DbCase) {
  const fasting = data.version?.fasting;
  if (data.intake.redFlags.length > 0 || fasting?.kind !== 'not-advised'
    || !(data.intake.fastAnyway ?? Boolean(fasting.fastAnyway))) return null;
  const context = engineContext(data);
  return context ? fastAnywaySafety(context.medicines, context.confirmations, context.window) : null;
}

function lineRule(line: DbLine): DrugRule | undefined {
  return ruleBook.rules.find((rule) => rule.id === line.rule_id && String(rule.version) === line.rule_version);
}

function matchingRule(row: MedicineRow, frequency = row.times_per_day) {
  const drug = row.product_id && findDrug(row.product_id);
  if (!drug) return undefined;
  const matches = rulesForMedicine(drug.atc.code, frequency ?? undefined);
  if (matches.length === 1) return matches[0];
  const candidates = rulesForAtc(drug.atc.code);
  return candidates.length === 1 ? candidates[0] : undefined;
}

const remedies: Record<BlockerCode, Remedy> = {
  'newer-red-flags': 'newer-case', superseded: 'system', 'red-flags-unreviewed': 'red-flags', 'no-lines': 'system',
  'no-timetable': 'system', 'plan-unreadable': 'system', 'confirm-medicine': 'identify', 'missing-strength': 'sign',
  'missing-frequency': 'identify', 'no-rule': 'system', 'unsupported-unit': 'timing',
  'band-modes-mismatch': 'fasting', unscheduled: 'timing', 'waiting-for-prescriber': 'prescriber',
  'prescriber-decision-missing': 'prescriber', 'needs-pharmacist': 'sign', 'patient-entered': 'sign',
  'unknown-medicine': 'system', 'medicine-missing': 'system', 'rule-mismatch': 'identify',
  'unscheduled-resolved-unsigned': 'sign', 'unsigned-clinical-input': 'system', 'unknown-slot': 'timing',
  'fasting-not-advised': 'fasting', 'fasting-advice-mismatch': 'system', 'dose-count': 'timing',
  'unsigned-rule': 'system', 'unknown-rule': 'system', 'min-gap-unset': 'sign', 'pharmacist-timing-unset': 'timing',
  'fixed-clock-timing-unset': 'timing', 'before-meal-timing-unset': 'timing', 'fixed-clock-outside-window': 'timing',
  'timing-not-in-rule': 'timing', 'slot-not-in-rule': 'sign', 'food-rule': 'timing', 'min-gap': 'timing',
  'interaction-gap': 'timing', 'pill-burden': 'timing', 'suhoor-before-wake': 'timing', 'slot-outside-window': 'timing',
  'invalid-dose': 'timing', 'no-split': 'timing', 'invalid-fixed-dose': 'timing', 'once-daily-dose': 'timing',
  'doses-must-be-spread': 'timing', 'wake-time-unknown': 'system',
};
const finding = (code: BlockerCode, ...medicineIds: string[]): Finding => ({ code, medicineIds, remedy: remedies[code] });

// Approval is open exactly when this list is empty, so a closed approval always has a reason to show.
export function approvalBlockers(data: DbCase, check: ReturnType<typeof checkedPlan>): Finding[] {
  const version = data.version;
  const found: Finding[] = [];
  if (data.newerRedFlagCase) found.push(finding('newer-red-flags'));
  if (data.superseded) found.push(finding('superseded'));
  if (data.intake.redFlags.length > 0 && !data.redFlagReview) found.push(finding('red-flags-unreviewed'));
  if (!version) return found;
  if (version.lines.length === 0) found.push(finding('no-lines'));
  const unresolved = new Set<string>();
  for (const row of data.medicines) {
    if (confirmed(row)) continue;
    unresolved.add(row.id);
    const code = !hasProductConfirmation(row) ? 'confirm-medicine' : !row.times_per_day ? 'missing-frequency' : 'missing-strength';
    found.push(finding(code, row.id));
  }
  for (const line of version.lines) {
    if (line.kind === 'scheduled' && line.dose_unit !== 'prescribed-dose') found.push(finding('unsupported-unit', line.medicine_id));
  }
  if (!check) return [...found, finding(engineContext(data) ? 'plan-unreadable' : 'no-timetable')];
  for (const issue of check.issues) {
    if (issue.severity !== 'block') continue;
    const [medicineId] = issue.medicineIds;
    if (issue.code === 'unscheduled') {
      // An unidentified medicine is unscheduled for that reason alone.
      if (unresolved.has(medicineId)) continue;
      const line = version.lines.find((entry) => entry.medicine_id === medicineId);
      found.push(finding(line?.reason === 'no-rule' || line?.reason === 'rule-not-advised' ? 'no-rule' : 'unscheduled', medicineId));
    } else {
      found.push(finding(issue.code, ...issue.medicineIds));
    }
  }
  // Two doses of one medicine can raise the same finding. It is one thing to fix.
  return found.filter((entry, index) => index === found.findIndex((other) => other.code === entry.code
    && other.medicineIds.join() === entry.medicineIds.join()));
}

function patternDoses(rule: DrugRule, frequency: number | null) {
  return rule.slots.find((entry) => entry.timesPerDay === frequency)?.doses ?? [];
}

// The times this rule lets a pharmacist choose. The form shows them and the server accepts no other.
export function timingChoices(rule: DrugRule | undefined, frequency: number | null): TimingChoice[] {
  if (!rule) return [];
  const clock: TimingChoice = { value: 'fixed-clock', beforeMeal: false, usual: true };
  if (rule.pharmacistTiming === 'fixed-clock') return [clock];
  const doses = patternDoses(rule, frequency);
  const early = doses.find((dose) => dose.beforeMeal !== undefined);
  const usual = new Set(doses.flatMap((dose) => [dose.slot, ...(dose.alternatives ?? [])]));
  const slots = (['suhoor', 'iftar', 'night'] as const).filter((slot) => !rule.forbiddenSlots?.includes(slot)
    && (!early || slot === early.slot || early.alternatives?.includes(slot)));
  return [
    ...slots.map((value) => ({ value, beforeMeal: value === early?.slot, usual: !!rule.pharmacistTiming || usual.has(value) })),
    ...(rule.pharmacistTiming === 'spread-doses' ? [clock] : []),
  ];
}

// These rules place one prescribed dose at a time. The plan check refuses any other quantity.
function takesSingleDoses(rule: DrugRule | undefined, frequency: number | null) {
  return !!rule?.pharmacistTiming && (rule.pharmacistTiming === 'fixed-clock'
    || (rule.labels.includes('move') && (rule.pharmacistTiming === 'spread-doses' || frequency === 1)));
}

function remainingDoses(version: NonNullable<DbCase['version']>, medicineId: string, frequency: number | null) {
  const scheduled = version.lines.filter((line) => line.medicine_id === medicineId && line.kind === 'scheduled');
  if (!frequency || scheduled.length === 0 || scheduled.length >= frequency) return 0;
  return Math.max(0, frequency - scheduled.reduce((sum, line) => sum + (line.dose_quantity ?? 0), 0));
}

// One signature may cover the doses of one medicine when each dose is the rule's own
// routine dose. A finding that a signature would hide keeps the doses apart.
const openSignature = new Set<PlanIssue['code']>(['needs-pharmacist', 'patient-entered']);
function signTogether(data: DbCase, medicineId: string, check: ReturnType<typeof checkedPlan>) {
  const lines = data.version?.lines.filter((line) => line.medicine_id === medicineId) ?? [];
  const row = data.medicines.find(({ id }) => id === medicineId);
  const routine = !!check && !!row && hasProductConfirmation(row) && lines.length > 1 && lines.every((line) =>
    line.kind === 'scheduled' && !line.signed_by && !line.requires_prescriber && line.dose_unit === 'prescribed-dose'
      && !!line.labels?.every((label) => label === 'move') && !lineRule(line)?.labels.includes('prescriber'))
    && check.issues.every((issue) => !issue.medicineIds.some((id) => id === medicineId)
      || issue.severity === 'warn' || openSignature.has(issue.code));
  return routine ? lines.map(({ id }) => id) : [];
}

function reviewLine(data: DbCase, line: DbLine): ReviewedLine {
  const version = data.version;
  const row = data.medicines.find(({ id }) => id === line.medicine_id);
  const rule = lineRule(line) ?? (row && matchingRule(row));
  const drug = row?.product_id && findDrug(row.product_id);
  const frequency = row?.times_per_day ?? null;
  // A prescriber contacted about the old details has not seen the corrected ones.
  const identifiedAt = Math.max(0, ...(version?.edits ?? []).filter(({ new_value }) => new_value.medicine_id === line.medicine_id
    && new_value.medicine_fields?.evidence).map(({ edited_at }) => Date.parse(edited_at)));
  return {
    ...line, warning_template_ids: rule && drug ? warningsFor(rule, drug, line.slot) : [], draftRule: rule?.reviewer === null,
    sent: !line.prescriber_name && (version?.edits.some((edit) => edit.plan_line_id === line.id && edit.note === sentToPrescriber
      && Date.parse(edit.edited_at) > identifiedAt) ?? false),
    timings: row && hasProductConfirmation(row) && frequency ? timingChoices(rule, frequency) : [],
    singleDose: takesSingleDoses(rule, frequency),
    remainingDoses: version ? remainingDoses(version, line.medicine_id, frequency) : 0,
    requires_prescriber: line.requires_prescriber || (rule?.labels.includes('prescriber') ?? false),
  };
}

// Medicines of the active plan that this request does not hold. Approval would end them.
export function leftOutMedicines(data: DbCase, current: readonly CurrentMedicine[]) {
  const sent = new Set(data.medicines.map((row) => {
    const selection = data.selections.find(({ id }) => id === row.id);
    return row.product_id ?? (selection?.answer === 'no' ? null : selection?.productId);
  }));
  return current.filter(({ productId }) => !productId || !sent.has(productId)).map(({ name }) => name);
}

export function reviewDetail(data: DbCase, revision: string, current: readonly CurrentMedicine[] = []): ReviewDetail {
  const version = data.version;
  const draft = version?.status === 'draft';
  const check = draft ? checkedPlan(data) : null;
  const blockers = draft || !version ? approvalBlockers(data, check) : [];
  // The engine reports each slot. The pharmacist reads one line per medicine.
  const warnings = [...new Map((check?.issues ?? []).filter(({ severity }) => severity === 'warn')
    .map((issue) => [issue.code + issue.medicineIds.join(), finding(issue.code, ...issue.medicineIds)])).values()];
  const listed = new Set<string>(data.medicines.map(({ id }) => id));
  const onMedicine = (id: string) => ({ medicineIds }: Finding) => medicineIds.includes(id);
  const onCase = ({ medicineIds }: Finding) => !medicineIds.some((id) => listed.has(id));
  return {
    id: data.id, patientName: data.patientName, fake: data.fake, category: data.category, score: data.score, profile: data.profile,
    redFlags: data.intake.redFlags, factors: data.factors, riskReason: data.riskReason, revision,
    redFlagReview: data.redFlagReview, newerRedFlagCase: data.newerRedFlagCase, laterCase: data.laterCase,
    canStartRedFlagDraft: !version && !data.redFlagReview && data.intake.redFlags.length > 0 && data.laterCase === null && engineContext(data) !== null,
    version: version && { id: version.id, status: version.status, pharmacist_name: version.pharmacist_name, licence_number: version.licence_number },
    medicines: data.medicines.map((row) => {
      const drug = row.product_id && findDrug(row.product_id);
      const selection = data.selections.find(({ id }) => id === row.id);
      const suggested = typeof selection?.productId === 'string' ? selection.productId : null;
      const confirmation = row.confirmation;
      const lines = version?.lines.filter((line) => line.medicine_id === row.id) ?? [];
      return {
        id: row.id, name: (drug && medicineName(drug)) || row.product_id || '',
        productId: row.product_id, strength: row.strength, frequency: row.times_per_day, form: row.form, activeIngredient: row.active_ingredient,
        strengthEntered: typeof selection?.strength === 'string' ? selection.strength : null,
        frequencyEntered: typeof selection?.frequency === 'string' ? selection.frequency : null,
        confirmed: confirmed(row), photo: row.photo_path ? 'available' : row.missing_reasons.photo === photoDeleted ? 'removed' : 'missing',
        source: selection?.source ?? null, rejected: selection?.answer === 'no', suggestedProduct: row.product_id ?? suggested,
        checkedBy: confirmation?.evidence ? { evidence: confirmation.evidence, note: confirmation.evidence_note ?? null } : null,
        canIdentify: !!draft && !row.inUse && lines.length > 0 && engineContext(data) !== null,
        signTogether: signTogether(data, row.id, check),
        lines: lines.map((line) => reviewLine(data, line)),
        blockers: blockers.filter(onMedicine(row.id)), warnings: warnings.filter(onMedicine(row.id)),
      };
    }),
    edits: version?.edits ?? [], blockers: blockers.filter(onCase), warnings: warnings.filter(onCase),
    approvable: !!draft && blockers.length === 0, photoCleanup: data.photoCleanup,
    products: draft ? drugCatalog.drugs.map((drug) => ({ id: drug.id, name: medicineName(drug) ?? drug.id })) : [],
    leftOut: draft ? leftOutMedicines(data, current) : [],
  };
}

const medicineName = (drug: NonNullable<ReturnType<typeof findDrug>>) => drug.briefName.value ?? drug.activeIngredient.value;

function lineChanges(line: PlanLine) {
  if (line.kind === 'unscheduled') return { kind: line.kind, slot: null, timing: null, labels: null, rule_id: null, rule_version: null,
    reason: line.reason, warning_template_ids: [], frequency_source: null };
  return {
    kind: line.kind, slot: line.slot, timing: line.kind === 'waiting-for-prescriber' ? null : line.timing ?? null, dose_quantity: line.dose?.quantity ?? null,
    dose_unit: line.dose?.unit ?? null, labels: line.labels, rule_id: line.rule.ruleId, rule_version: String(line.rule.ruleVersion),
    reason: line.kind === 'scheduled' ? null : line.reason, warning_template_ids: line.warnings,
    frequency_source: line.kind === 'scheduled' ? 'pharmacist-confirmed' : null,
  };
}

// The corrected medicine record, its new lines, and the safety settings that follow from both.
export function identifiedMedicine(data: DbCase, edit: Extract<EditInput, { kind: 'identify' }>) {
  const row = data.medicines.find(({ id }) => id === edit.medicineId);
  const drug = findDrug(edit.productId);
  const context = engineContext(data);
  if (!row || row.inUse || !drug || !context || !data.version?.lines.some((line) => line.medicine_id === row.id)) return null;
  if (!edit.note && data.selections.find(({ id }) => id === row.id)?.answer === 'no') return null;
  const product = {
    id: drug.id, ingredient: drug.activeIngredient.value, strength: edit.strength, form: drug.form.value, frequency: edit.frequency,
  };
  const identified: MedicineRow = {
    ...row, product_id: drug.id, active_ingredient: product.ingredient, strength: product.strength, form: product.form,
    times_per_day: product.frequency, frequency_source: 'pharmacist-confirmed',
    confirmation: { product_id: drug.id, confirmed_at: context.window.maghrib, reason: null },
  };
  const lines = draftLinesFor(medicineForCheck(identified), confirmationForCheck(identified), context.window);
  const used = new Set(lines.flatMap((line) => line.kind === 'unscheduled' ? [] : [line.rule.ruleId]));
  return {
    product, lines: lines.map(lineChanges), rules: ruleBook.rules.filter(({ id }) => used.has(id)),
    safety: refreshedFastAnywaySafety({ ...data, medicines: data.medicines.map((entry) => entry === row ? identified : entry) }),
  };
}

export function signable(data: DbCase, edit: Extract<EditInput, { kind: 'sign' }>) {
  const lines = data.version?.lines.filter(({ id }) => edit.lineIds.includes(id)) ?? [];
  const row = data.medicines.find(({ id }) => id === lines[0]?.medicine_id);
  if (!row || lines.length !== edit.lineIds.length || lines.some((line) => line.kind !== 'scheduled' || line.medicine_id !== row.id)
    || !hasProductConfirmation(row) || !row.times_per_day || !(row.strength ?? edit.strength)) return false;
  if (lines.length === 1) return true;
  const together = signTogether(data, row.id, checkedPlan(data));
  return together.length === lines.length && together.every((id) => edit.lineIds.includes(id));
}

// The findings that only this dose's own time can cause.
const ownTiming = new Set<PlanIssue['code']>(['timing-not-in-rule', 'before-meal-timing-unset', 'fixed-clock-timing-unset',
  'fixed-clock-outside-window', 'slot-outside-window', 'suhoor-before-wake']);
function timingProblems(data: DbCase, line: DbLine, changes: Partial<DbLine>, strength: string, frequency: number): PlanIssue['code'][] {
  const version = data.version;
  if (!version) return [];
  const issues = checkedPlan({
    ...data, version: { ...version, lines: [{ ...line, ...changes, reason: null }] },
    medicines: data.medicines.map((row) => row.id === line.medicine_id
      ? { ...row, strength, times_per_day: frequency, frequency_source: row.frequency_source ?? 'pharmacist-confirmed' } : row),
  })?.issues ?? [];
  return [...new Set(issues.filter(({ code }) => ownTiming.has(code)).map(({ code }) => code))];
}

export function reviewChanges(data: DbCase, edit: Extract<EditInput, { kind: 'note' | 'send' | 'schedule' }>) {
  const version = data.version;
  const line = version?.lines.find(({ id }) => id === edit.lineId);
  if (!version || !line) return null;
  if (edit.kind === 'note') return { changes: { note: edit.note }, rule: null, medicine: null, problems: [] };
  if (edit.kind === 'send') {
    if (line.kind !== 'waiting-for-prescriber') return null;
    return { changes: { note: sentToPrescriber }, rule: null, medicine: null, problems: [] };
  }
  const row = data.medicines.find(({ id }) => id === line.medicine_id);
  if (!row || !hasProductConfirmation(row)) return null;

  const { schedule } = edit;
  const strength = row.strength ?? schedule.strength;
  const frequency = row.times_per_day ?? schedule.frequency;
  if (!strength || !frequency) return null;
  if (schedule.additional && schedule.dose > remainingDoses(version, row.id, frequency)) return null;
  const matched = matchingRule(row, frequency);
  const { draftRule, rule } = line.rule_id ? { draftRule: null, rule: lineRule(line) }
    : { draftRule: matched, rule: matched };
  if (!rule || (draftRule && draftRule.reviewer !== null)) return null;
  const choice = timingChoices(rule, frequency).find(({ value }) => value === schedule.slot);
  const requiresPrescriber = line.requires_prescriber || rule.labels.includes('prescriber');
  if (!choice || (requiresPrescriber && !schedule.prescriber) || (schedule.slot === 'fixed-clock' && !schedule.clock)
    || choice.beforeMeal !== (schedule.beforeMealMinutes !== null)
    || (takesSingleDoses(rule, frequency) && schedule.dose !== 1)) return null;
  const drug = row.product_id && findDrug(row.product_id);
  if (drug && drug.noSplit && !Number.isInteger(schedule.dose)) return null;
  const timing = schedule.slot === 'fixed-clock' && schedule.clock
    ? { kind: 'fixed-clock' as const, localTime: schedule.clock, timeZone: timetableTimeZone(data.city) }
    : schedule.beforeMealMinutes === null ? null : { kind: 'before-meal' as const, minutes: schedule.beforeMealMinutes };
  const slot = schedule.slot === 'fixed-clock' ? null : schedule.slot;
  const changes = {
    kind: 'scheduled' as const, slot, timing,
    dose_quantity: schedule.dose, dose_unit: schedule.unit, labels: line.labels ?? rule.labels.map((label) => labelIdSchema.parse(label)),
    rule_id: rule.id, rule_version: String(rule.version), frequency_source: 'pharmacist-confirmed' as const,
    warning_template_ids: drug ? warningsFor(rule, drug, slot) : [],
  };
  return {
    changes: { ...changes, sign_off: true, ...(requiresPrescriber ? { prescriber_name: schedule.prescriber } : {}) },
    rule: draftRule ?? null,
    medicine: row.strength === null || row.times_per_day === null ? { strength, frequency } : null,
    problems: timingProblems(data, line, changes, strength, frequency),
  };
}
