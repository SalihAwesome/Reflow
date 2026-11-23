import { demoDay } from '../clock/handlers';
import type { Confirmation, Medicine, PharmacistSignOff, PlanLine, UnscheduledReason } from '../contracts/model';
import { ruleBook, rulesForAtc, rulesForMedicine, type DrugRule } from '../contracts/rules';
import type { UtcTime } from '../contracts';
import { fastingWindow, timetableTimeZone } from '../engine/fasting-window';
import { findDrug, warningsFor } from '../engine/plan';
import { checkPlan } from '../engine/plan-check';
import type { RiskScore } from '../engine/risk';
import type { DbCase, DbLine, EditInput, ReviewDetail } from './model';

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

function medicineForCheck(row: DbCase['medicines'][number]): Medicine {
  const value = <T>(data: T | null, key: string) => data ?? { value: null, reason: row.missing_reasons[key] ?? 'Not recorded' };
  const frequency = row.times_per_day && row.frequency_source
    ? { timesPerDay: row.times_per_day, source: row.frequency_source } : null;
  return {
    id: row.id, productId: value(row.product_id, 'product_id'), activeIngredient: value(row.active_ingredient, 'active_ingredient'),
    strength: value(row.strength, 'strength'), form: value(row.form, 'form'), frequency: value(frequency, 'frequency'),
    photo: value(row.photo_path, 'photo'), matchConfidence: value(row.match_confidence, 'match_confidence'),
    tagId: { value: null, reason: 'No tag is involved in pharmacist review' },
  };
}

function confirmationForCheck(row: DbCase['medicines'][number]): Confirmation[] {
  const value = row.confirmation;
  if (!value) return [];
  if (value.product_id && value.confirmed_at) {
    return [{ kind: 'confirmed', medicineId: row.id, productId: value.product_id, confirmedAt: value.confirmed_at }];
  }
  return [{ kind: 'unconfirmed', medicineId: row.id, reason: value.reason ?? 'No confirmed product' }];
}

function hasProductConfirmation(row: DbCase['medicines'][number]) {
  return !!(row.product_id && row.confirmation?.product_id === row.product_id && row.confirmation.confirmed_at);
}

function confirmed(row: DbCase['medicines'][number]) {
  return hasProductConfirmation(row) && !!(row.strength && row.times_per_day && row.frequency_source);
}

export function checkedPlan(data: DbCase) {
  const version = data.version;
  const date = data.intake.windowDate ?? (data.fake ? demoDay.date : null);
  if (!version || !date) return null;
  const lines = version.lines.map(decodeLine);
  if (lines.some((line) => line === null)) return null;
  const factors = data.factors.map((factor) => ({ ...factor, answers: [] }));
  let risk: RiskScore;
  if (data.category === 'incomplete') {
    risk = { category: data.category, score: null, reason: data.riskReason ?? 'Assessment incomplete', factors, missing: [] };
  } else {
    if (data.score === null) return null;
    risk = { category: data.category, score: data.score, factors };
  }
  try {
    const tomorrow = new Date(date + 'T00:00:00Z');
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
    return checkPlan({ lines: lines.filter((line) => line !== null), fasting: version.fasting }, {
      patient: data, medicines: data.medicines.map(medicineForCheck), risk,
      window: fastingWindow(data.city, date), nextWindow: fastingWindow(data.city, tomorrow.toISOString().slice(0, 10)),
      confirmations: data.medicines.flatMap(confirmationForCheck), suhoorMealTime: null,
      wakeTime: { value: null, reason: 'Wake time is not recorded in this intake' },
    });
  } catch {
    return null;
  }
}

function lineRule(line: DbLine): DrugRule | undefined {
  return ruleBook.rules.find((rule) => rule.id === line.rule_id && String(rule.version) === line.rule_version);
}

function matchingRule(row: DbCase['medicines'][number], frequency = row.times_per_day) {
  const drug = row.product_id && findDrug(row.product_id);
  if (!drug) return undefined;
  const matches = rulesForMedicine(drug.atc.code, frequency ?? undefined);
  if (matches.length === 1) return matches[0];
  const candidates = rulesForAtc(drug.atc.code);
  return candidates.length === 1 ? candidates[0] : undefined;
}

export function canApprove(data: DbCase, check: ReturnType<typeof checkedPlan>) {
  return data.version?.status === 'draft' && data.version.lines.length > 0 && data.intake.redFlags.length === 0
    && data.medicines.every(confirmed) && data.version.lines.every(({ dose_unit }) => dose_unit === 'prescribed-dose')
    && check?.approvable === true;
}

export function reviewDetail(data: DbCase, revision: string): ReviewDetail {
  const check = data.version?.status === 'draft' ? checkedPlan(data) : null;
  const version = data.version;
  return {
    id: data.id, patientName: data.patientName, fake: data.fake, category: data.category, score: data.score,
    redFlags: data.intake.redFlags, factors: data.factors, riskReason: data.riskReason, revision,
    version: version && { id: version.id, status: version.status, pharmacist_name: version.pharmacist_name, licence_number: version.licence_number },
    medicines: data.medicines.map((row) => {
      const drug = row.product_id && findDrug(row.product_id);
      const selection = data.selections.find(({ id }) => id === row.id);
      return {
        id: row.id, name: (drug && (drug.briefName.value ?? drug.activeIngredient.value)) || row.product_id || row.id,
        productId: row.product_id, strength: row.strength, frequency: row.times_per_day, form: row.form, activeIngredient: row.active_ingredient,
        strengthEntered: typeof selection?.strength === 'string' ? selection.strength : null,
        frequencyEntered: typeof selection?.frequency === 'string' ? selection.frequency : null,
        confirmed: confirmed(row), photo: row.photo_path ? 'available' : row.missing_reasons.photo === photoDeleted ? 'removed' : 'missing',
        source: selection?.source ?? null,
      };
    }),
    lines: (version?.lines ?? []).map((line) => {
      const row = data.medicines.find(({ id }) => id === line.medicine_id);
      const rule = lineRule(line) ?? (row && matchingRule(row));
      const drug = row?.product_id && findDrug(row.product_id);
      return { ...line, warning_template_ids: rule && drug ? warningsFor(rule, drug, line.slot) : [], draftRule: rule?.reviewer === null,
        sent: !line.prescriber_name && (version?.edits.some((edit) => edit.plan_line_id === line.id && edit.note === sentToPrescriber) ?? false),
        editable: !!(row && hasProductConfirmation(row) && (rule || (row.product_id && findDrug(row.product_id) && !row.times_per_day))),
        missingStrength: row?.strength === null, missingFrequency: row?.times_per_day === null,
        canAddDose: !!(row?.times_per_day && version && canAddDose(version, line, row.times_per_day)),
        requires_prescriber: line.requires_prescriber || (rule?.labels.includes('prescriber') ?? false),
      };
    }),
    edits: version?.edits ?? [], issues: check ? [...check.issues] : [], approvable: canApprove(data, check),
    missingContext: version?.status === 'draft' && !check,
    needsFastingSignOff: version?.fasting.kind === 'not-advised' && version.fasting.signOff === null,
    photoCleanup: data.photoCleanup,
  };
}

function canAddDose(version: NonNullable<DbCase['version']>, line: DbLine, frequency: number) {
  const scheduled = version.lines.filter((entry) => entry.medicine_id === line.medicine_id && entry.kind === 'scheduled');
  return scheduled[0]?.id === line.id && scheduled.length < frequency;
}

export function reviewChanges(data: DbCase, edit: Exclude<EditInput, { kind: 'sign-fasting' }>) {
  const version = data.version;
  const line = version?.lines.find(({ id }) => id === edit.lineId);
  if (!version || !line) return null;
  if (edit.kind === 'note') return { changes: { note: edit.note }, rule: null, medicine: null };
  if (edit.kind === 'send') {
    if (line.kind !== 'waiting-for-prescriber') return null;
    return { changes: { note: sentToPrescriber }, rule: null, medicine: null };
  }
  const row = data.medicines.find(({ id }) => id === line.medicine_id);
  if (!row || !hasProductConfirmation(row)) return null;
  if (edit.kind === 'sign') return line.kind === 'scheduled' && confirmed(row)
    ? { changes: { sign_off: true }, rule: null, medicine: null } : null;

  const { schedule } = edit;
  const strength = row.strength ?? schedule.strength;
  const frequency = row.times_per_day ?? schedule.frequency;
  if (!strength || !frequency) return null;
  if (schedule.additional && !canAddDose(version, line, frequency)) return null;
  const matched = matchingRule(row, frequency);
  const { draftRule, rule } = line.rule_id ? { draftRule: null, rule: lineRule(line) }
    : { draftRule: matched, rule: matched };
  if (!rule || (draftRule && draftRule.reviewer !== null)) return null;
  const requiresPrescriber = line.requires_prescriber || rule.labels.includes('prescriber');
  if ((requiresPrescriber && !schedule.prescriber) || (schedule.slot === 'fixed-clock' && !schedule.clock)
    || (schedule.beforeMealMinutes !== null && schedule.slot !== 'suhoor')) return null;
  const timing = schedule.slot === 'fixed-clock' ? { kind: 'fixed-clock', localTime: schedule.clock, timeZone: timetableTimeZone(data.city) }
    : schedule.beforeMealMinutes === null ? null : { kind: 'before-meal', minutes: schedule.beforeMealMinutes };
  const drug = row.product_id && findDrug(row.product_id);
  const slot = schedule.slot === 'fixed-clock' ? null : schedule.slot;
  return {
    changes: {
      kind: 'scheduled', slot, timing,
      dose_quantity: schedule.dose, dose_unit: schedule.unit, labels: line.labels ?? rule.labels,
      rule_id: rule.id, rule_version: String(rule.version), frequency_source: 'pharmacist-confirmed',
      warning_template_ids: drug ? warningsFor(rule, drug, slot) : [],
      sign_off: true, ...(requiresPrescriber ? { prescriber_name: schedule.prescriber } : {}),
    },
    rule: draftRule ?? null,
    medicine: row.strength === null || row.times_per_day === null ? { strength, frequency } : null,
  };
}
