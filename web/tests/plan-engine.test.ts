import { describe, expect, test } from 'vitest';
import { parseMedicineId, parseUtcTime, type Missing } from '../lib/contracts';
import type {
  Confirmation, Medicine, Patient, PharmacistSignOff, PlanLine, PlanVersion,
} from '../lib/contracts/model';
import { ruleBook, type Interaction, type RuleBook } from '../lib/contracts/rules';
import { bandClasses, noBandClass } from '../lib/engine/plan';
import {
  checkPlan, draftPlan, fastingWindow, openCase, patientFastingWindow, planTemplateIds,
  riskScore, slotTimes, type DraftContext, type FastingWindow, type PlanCheckContext,
} from '../lib/engine';
import abuKhalid from '../../supabase/seed/fake-abu-khalid-medicines.json';
import riskSeed from '../../supabase/seed/fake-risk-answers.json';

// U15's check. Abu Khalid is the brief's fictional demo patient. His medicines are
// fake data in supabase/seed/. Every rule the engine applies is a clinical draft.

const date = '2027-02-10';
const window = fastingWindow('Doha', date);
const nextWindow = fastingWindow('Doha', '2027-02-11');
const missing = (reason: string): Missing => ({ value: null, reason });

const patient: Patient = {
  id: 'fake-abu-khalid',
  language: 'ar',
  city: 'Doha',
  conditions: ['answered:pregnancy', 'answered:red-flags'],
  ageYears: 62,
  weightKg: missing('fake profile'),
  caregiverId: missing('fake profile'),
  consents: [],
  fake: true,
};

const medicines: Medicine[] = abuKhalid.medicines.map((entry) => ({
  id: parseMedicineId(entry.id),
  productId: entry.productId,
  activeIngredient: missing('fake profile'),
  strength: entry.strength,
  form: missing('fake profile'),
  frequency: { timesPerDay: entry.timesPerDay, source: 'patient-entered' },
  photo: missing('fake profile'),
  matchConfidence: missing('fake profile'),
  tagId: missing('fake profile'),
}));
const byProduct = (productId: string) => medicines.find((entry) => entry.productId === productId)!;
const glargine = byProduct('insulin-glargine');
const gliclazide = byProduct('gliclazide-mr');
const metformin = byProduct('metformin');
const bisoprolol = byProduct('bisoprolol');
const levodopa = byProduct('levodopa');

const confirmedAt = parseUtcTime('2027-02-09T10:00:00Z');
const confirmations: Confirmation[] = medicines.map((entry) => ({
  kind: 'confirmed', medicineId: entry.id, productId: entry.productId as string, confirmedAt,
}));
const risk = riskScore(riskSeed.answers);
const context: DraftContext = { confirmations, risk, fastAnyway: abuKhalid.fastAnyway };
const draft = () => draftPlan(patient, medicines, window, context);

const checkContext: PlanCheckContext = {
  patient,
  medicines,
  window,
  nextWindow,
  suhoorMealTime: null,
  wakeTime: parseUtcTime('2027-02-11T00:30:00Z'),
  risk,
  confirmations,
};
const version = (lines: readonly PlanLine[], fasting = draft().fasting): PlanVersion => ({
  id: 'fake-version', planId: 'fake-plan', version: 1, status: 'draft', lines, fasting,
});
const linesFor = (lines: readonly PlanLine[], medicine: Medicine) =>
  lines.filter((line) => line.medicineId === medicine.id);
const codes = (result: ReturnType<typeof checkPlan>, severity?: 'block' | 'warn') =>
  [...new Set(result.issues.filter((issue) => !severity || issue.severity === severity).map((issue) => issue.code))].sort();

const signOff: PharmacistSignOff = {
  pharmacistId: 'fake-pharmacist', pharmacistName: 'Fake Pharmacist', signedAt: parseUtcTime('2027-02-09T12:00:00Z'),
};
const prescriberDecision = { prescriberName: 'Fake Prescriber', recordedBy: signOff };

// What a pharmacist's edits leave once each line is resolved: every review signed,
// and each Prescriber line rewritten with the prescriber's decision.
function resolveLine(line: PlanLine): PlanLine {
  if (line.kind !== 'scheduled') return line;
  return {
    ...line, signOff,
    prescriberDecision: line.labels.includes('prescriber') ? prescriberDecision : null,
  };
}
const scheduledFromDecision = (
  waiting: Extract<PlanLine, { kind: 'waiting-for-prescriber' }>, slot: 'iftar' | 'night' | 'suhoor',
): PlanLine => ({
  kind: 'scheduled', medicineId: waiting.medicineId, slot, dose: { quantity: 1, unit: 'prescribed-dose' },
  labels: waiting.labels, rule: waiting.rule, warnings: waiting.warnings,
  frequencySource: 'patient-entered', signOff, prescriberDecision,
});

describe('draftPlan', () => {
  test('drafts the five lines of the brief\'s demo table for Abu Khalid', () => {
    const { lines } = draft();
    // Basal insulin is Adjust + Prescriber: the repo owner chose on 2026-11-21 to keep the
    // stricter rule, so the line waits for the doctor with no slot, like every Prescriber line.
    expect(linesFor(lines, glargine)).toEqual([{
      kind: 'waiting-for-prescriber', medicineId: glargine.id, slot: null, dose: null,
      labels: ['prescriber', 'adjust'], reason: 'rule-escalates-to-prescriber',
      rule: { ruleId: 'basal-insulin', ruleVersion: 1 },
      warnings: ['console.rule.basal-insulin.dose-often-reduced'],
    }]);
    expect(linesFor(lines, gliclazide)).toEqual([{
      kind: 'scheduled', medicineId: gliclazide.id, slot: 'iftar',
      dose: { quantity: 1, unit: 'prescribed-dose' }, labels: ['adjust'],
      rule: { ruleId: 'sulfonylurea', ruleVersion: 1 }, warnings: [],
      frequencySource: 'patient-entered', signOff: null, prescriberDecision: null,
    }]);
    expect(linesFor(lines, metformin).map((line) => [line.labels, line.slot, line.dose])).toEqual([
      [['move'], 'iftar', { quantity: 2, unit: 'prescribed-dose' }],
      [['move'], 'suhoor', { quantity: 1, unit: 'prescribed-dose' }],
    ]);
    expect(linesFor(lines, bisoprolol).map((line) => [line.kind, line.labels, line.slot])).toEqual([
      ['scheduled', ['move'], 'iftar'],
    ]);
    expect(linesFor(lines, levodopa)).toEqual([{
      kind: 'waiting-for-prescriber', medicineId: levodopa.id, slot: null, dose: null,
      labels: ['prescriber'], reason: 'rule-escalates-to-prescriber',
      rule: { ruleId: 'levodopa', ruleVersion: 1 },
      warnings: ['console.rule.levodopa.long-acting-options', 'console.rule.levodopa.band-monitoring'],
    }]);
    expect(lines).toHaveLength(6);
    expect(draft()).toMatchObject({ status: 'draft', fake: true });
  });

  test('a high score says "Fasting not advised", and his fast-anyway draft adds the glucose checks', () => {
    expect(risk).toMatchObject({ category: 'high', score: 7 });
    const { fasting } = draft();
    expect(fasting).toMatchObject({
      kind: 'not-advised', risk: 'high', score: 7, label: 'not-advised',
      templateId: planTemplateIds.fastingNotAdvised, signOff: null,
    });
    if (fasting.kind !== 'not-advised' || fasting.fastAnyway === null) throw new Error('expected a fast-anyway draft');
    // Across the fasting day, fajr to maghrib. No source gives the check times, so the
    // pharmacist sets them (the repo owner chose this on 2026-11-21).
    expect(fasting.fastAnyway.glucoseChecks).toEqual({
      from: window.fajr, until: window.maghrib,
      times: { value: null, reason: expect.stringMatching(/pharmacist sets/) },
      templateId: planTemplateIds.glucoseChecks,
      status: 'clinical-draft', source: expect.stringMatching(/^docs\/project-brief\.md/),
    });
    expect(fasting.fastAnyway.bandModes).toEqual([
      'sleep', 'sos', 'fall', 'doseBuzz', 'lowSugarWarning', 'heartRateTooLow', 'wearingOff',
    ]);
    expect(fasting.fastAnyway.breakFastRules).toMatchObject({
      templateId: planTemplateIds.breakFastRules, status: 'clinical-draft',
    });

    const notFasting = draftPlan(patient, medicines, window, { ...context, fastAnyway: false }).fasting;
    expect(notFasting).toMatchObject({ kind: 'not-advised', fastAnyway: null });
  });

  test('an incomplete score gives the same line as a high one, and a low score gives none', () => {
    const incomplete = riskScore({ ...riskSeed.answers, a1c: null });
    expect(incomplete.category).toBe('incomplete');
    expect(draftPlan(patient, medicines, window, { ...context, risk: incomplete }).fasting)
      .toMatchObject({ kind: 'not-advised', risk: 'incomplete', score: null });

    const low = riskScore({
      ...riskSeed.answers, treatment: ['nutrition-or-monotherapy'], nephropathy: 'egfr-above-60',
      'glucose-monitoring': 'as-indicated',
    });
    expect(low.category).toBe('low');
    expect(draftPlan(patient, medicines, window, { ...context, risk: low }).fasting)
      .toEqual({ kind: 'assessed', risk: 'low', score: low.score });
  });

  test('a medicine the engine cannot place gets the D17 line, with no slot, dose, or label', () => {
    const unscheduled = (medicine: Medicine, confirmed = confirmations) =>
      draftPlan(patient, [medicine], window, { ...context, confirmations: confirmed }).lines;
    const d17 = (medicine: Medicine, reason: string) => [{
      kind: 'unscheduled', medicineId: medicine.id, slot: null, dose: null, labels: null, reason,
    }];
    expect(unscheduled(metformin, [])).toEqual(d17(metformin, 'not-confirmed'));
    expect(unscheduled(metformin, [{ kind: 'unconfirmed', medicineId: metformin.id, reason: 'patient said no' }]))
      .toEqual(d17(metformin, 'not-confirmed'));
    // A confirmation of a different product does not confirm this one.
    expect(unscheduled(metformin, [{ kind: 'confirmed', medicineId: metformin.id, productId: 'bisoprolol', confirmedAt }]))
      .toEqual(d17(metformin, 'not-confirmed'));
    // The latest answer counts: "no" after "yes" revokes the confirmation.
    const yes = confirmations.find((entry) => entry.medicineId === metformin.id)!;
    expect(unscheduled(metformin, [yes, { kind: 'unconfirmed', medicineId: metformin.id, reason: 'patient said no' }]))
      .toEqual(d17(metformin, 'not-confirmed'));
    const noProduct = { ...metformin, productId: missing('no match') };
    expect(unscheduled(noProduct)).toEqual(d17(noProduct, 'no-product'));
    const noFrequency = { ...metformin, frequency: missing('not asked yet') };
    expect(unscheduled(noFrequency)).toEqual(d17(noFrequency, 'no-frequency'));
    // The beta-blocker rule is for once-daily medicines only.
    const twiceDaily: Medicine = { ...bisoprolol, frequency: { timesPerDay: 2, source: 'patient-entered' } };
    expect(unscheduled(twiceDaily)).toEqual(d17(twiceDaily, 'no-pattern'));
  });

  test('the engine is pure: the same inputs give the same plan', () => {
    const first = draft();
    const second = draft();
    expect(second).toEqual(first);
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));
  });

  test('openCase drafts the plan when no red flag is set', () => {
    expect(openCase(patient, medicines, window, context)).toEqual({ kind: 'draft', redFlags: [], draft: draft() });
  });
});

describe('checkPlan', () => {
  test('places the slots by D1 in the day\'s window', () => {
    const times = slotTimes(window, null);
    expect(times.iftar).toBe(window.maghrib);
    expect(Date.parse(times.night) - Date.parse(window.maghrib)).toBe(180 * 60_000);
    expect(Date.parse(window.nextFajr) - Date.parse(times.suhoor)).toBe(45 * 60_000);
    const meal = parseUtcTime('2027-02-11T00:15:00Z');
    expect(slotTimes(window, meal).suhoor).toBe(meal);
  });

  test('an edit putting two spaced drugs in one slot fails checkPlan', () => {
    // A synthetic pair for this test only. rules/interactions.yaml holds no pair yet.
    const pair: Interaction = {
      id: 'synthetic-test-pair', first: ['A10BA02'], second: ['C07AB07'], minGapHours: 2,
      source: 'Synthetic test pair, not a clinical fact.', status: 'clinical-draft', reviewer: null,
      reason: 'Test fixture.',
    };
    const lines = draft().lines;
    const inOneSlot = checkPlan(version(lines), { ...checkContext, interactions: [pair] });
    expect(inOneSlot.approvable).toBe(false);
    expect(inOneSlot.issues).toContainEqual({
      code: 'interaction-gap', severity: 'block', medicineIds: [metformin.id, bisoprolol.id],
      interactionId: 'synthetic-test-pair', gapMinutes: 0, minGapMinutes: 120,
    });
    // Moved to the night slot, 3 hours after iftar, the pair is far enough apart.
    const moved = lines.map((line) =>
      line.medicineId === bisoprolol.id && line.kind === 'scheduled' && line.slot !== null
        ? { ...line, slot: 'night' as const } : line);
    expect(codes(checkPlan(version(moved), { ...checkContext, interactions: [pair] }))).not.toContain('interaction-gap');
  });

  test('splitting gliclazide MR fails, and the same split of metformin does not', () => {
    const split = (medicine: Medicine) => draft().lines.flatMap((line): PlanLine[] =>
      line.medicineId === medicine.id && line.kind === 'scheduled' && line.slot === 'iftar'
        ? [{ ...line, dose: { ...line.dose, quantity: 0.5 } }, { ...line, slot: 'suhoor', dose: { ...line.dose, quantity: 0.5 } }]
        : [line]);
    const gliclazideSplit = checkPlan(version(split(gliclazide)), checkContext);
    expect(gliclazideSplit.issues.filter((issue) => issue.code === 'no-split')).toEqual([
      { code: 'no-split', severity: 'block', medicineIds: [gliclazide.id], slot: 'iftar', quantity: 0.5 },
      { code: 'no-split', severity: 'block', medicineIds: [gliclazide.id], slot: 'suhoor', quantity: 0.5 },
    ]);
    expect(codes(checkPlan(version(split(metformin)), checkContext))).not.toContain('no-split');
  });

  test('the plan cannot be approved while the levodopa line has no prescriber decision', () => {
    const fasting = draft().fasting;
    if (fasting.kind !== 'not-advised') throw new Error('expected not-advised');
    const signedFasting = { ...fasting, signOff };
    // Every other line resolved. The insulin line has its prescriber's decision.
    const lines = draft().lines.map((line) =>
      line.kind === 'waiting-for-prescriber' && line.medicineId === glargine.id
        ? scheduledFromDecision(line, 'iftar')
        : resolveLine(line));
    const waiting = checkPlan(version(lines, signedFasting), checkContext);
    expect(waiting.approvable).toBe(false);
    expect(codes(waiting, 'block')).toEqual(['waiting-for-prescriber']);
    expect(waiting.issues.find((issue) => issue.severity === 'block'))
      .toMatchObject({ medicineIds: [levodopa.id] });

    // Scheduling it without the prescriber's decision still blocks.
    const levodopaLine = lines.find((line) => line.medicineId === levodopa.id)!;
    if (levodopaLine.kind !== 'waiting-for-prescriber') throw new Error('expected waiting');
    const scheduled = scheduledFromDecision(levodopaLine, 'iftar');
    const noDecision = lines.map((line) => line === levodopaLine ? { ...scheduled, prescriberDecision: null } : line);
    expect(codes(checkPlan(version(noDecision, signedFasting), checkContext), 'block'))
      .toEqual(['prescriber-decision-missing']);
    const blankName = lines.map((line) => line === levodopaLine
      ? { ...scheduled, prescriberDecision: { ...prescriberDecision, prescriberName: '  ' } } : line);
    expect(codes(checkPlan(version(blankName, signedFasting), checkContext), 'block'))
      .toEqual(['prescriber-decision-missing']);

    const decided = lines.map((line) => line === levodopaLine ? scheduled : line);
    expect(checkPlan(version(decided, signedFasting), checkContext).approvable).toBe(true);
  });

  test('Adjust, Not advised, D17, and patient-entered lines block approval until a named pharmacist resolves them', () => {
    const blocks = checkPlan(version(draft().lines), checkContext);
    expect(blocks.approvable).toBe(false);
    expect(codes(blocks, 'block')).toEqual([
      'fasting-not-advised', 'needs-pharmacist', 'patient-entered', 'waiting-for-prescriber',
    ]);
    const d17 = draftPlan(patient, [metformin], window, { ...context, confirmations: [] });
    expect(codes(checkPlan(version(d17.lines, d17.fasting), { ...checkContext, medicines: [metformin] }), 'block'))
      .toEqual(['fasting-not-advised', 'unscheduled']);
    // A sign-off with a blank name is no sign-off.
    const unnamed = { ...signOff, pharmacistName: ' ' };
    const gliclazideLine = draft().lines.find((line) => line.medicineId === gliclazide.id)!;
    if (gliclazideLine.kind !== 'scheduled') throw new Error('expected scheduled');
    const zeroWidth = { ...signOff, pharmacistName: '\u200b' };
    for (const blank of [unnamed, zeroWidth]) {
      expect(codes(checkPlan(version([{ ...gliclazideLine, signOff: blank }]), checkContext), 'block'))
        .toContain('needs-pharmacist');
    }
    expect(codes(checkPlan(version([{ ...gliclazideLine, signOff: unnamed }]), checkContext), 'block'))
      .toContain('needs-pharmacist');
  });

  test('an unsigned rule blocks approval for a patient who is not fake', () => {
    const real = { ...patient, fake: false };
    const fasting = draft().fasting;
    if (fasting.kind !== 'not-advised') throw new Error('expected not-advised');
    const bisoprololLine = resolveLine(draft().lines.find((line) => line.medicineId === bisoprolol.id)!);
    const only = { ...checkContext, medicines: [bisoprolol] };
    const forFake = checkPlan(version([bisoprololLine], { ...fasting, signOff }), only);
    expect(forFake.approvable).toBe(true);
    const forReal = checkPlan(version([bisoprololLine], { ...fasting, signOff }), { ...only, patient: real });
    expect(forReal.approvable).toBe(false);
    expect(forReal.issues).toContainEqual({
      code: 'unsigned-rule', severity: 'block', medicineIds: [bisoprolol.id], ruleId: 'beta-blocker',
    });
    expect(draftPlan(real, medicines, window, context).fake).toBe(false);
  });

  test('warns when more than 6 tablets land in one slot (D6)', () => {
    const heavy = draft().lines.map((line) =>
      line.medicineId === metformin.id && line.kind === 'scheduled' && line.slot === 'iftar'
        ? { ...line, dose: { ...line.dose, quantity: 6 } } : line);
    // Iftar holds 6 metformin, 1 gliclazide, and 1 bisoprolol.
    expect(checkPlan(version(heavy), checkContext).issues).toContainEqual({
      code: 'pill-burden', severity: 'warn', medicineIds: [gliclazide.id, metformin.id, bisoprolol.id],
      slot: 'iftar', count: 8, max: 6,
    });
    expect(codes(checkPlan(version(draft().lines), checkContext))).not.toContain('pill-burden');
  });

  test('a suhoor dose must come after the patient\'s wake time', () => {
    const suhoor = slotTimes(window, null).suhoor;
    const late = parseUtcTime(new Date(Date.parse(suhoor) + 60_000).toISOString().replace('.000Z', 'Z'));
    expect(checkPlan(version(draft().lines), { ...checkContext, wakeTime: late }).issues).toContainEqual({
      code: 'suhoor-before-wake', severity: 'block', medicineIds: [metformin.id], slot: 'suhoor',
    });
    expect(codes(checkPlan(version(draft().lines), { ...checkContext, wakeTime: suhoor }))).not.toContain('suhoor-before-wake');
    expect(checkPlan(version(draft().lines), { ...checkContext, wakeTime: missing('not measured yet') }).issues)
      .toContainEqual({ code: 'wake-time-unknown', severity: 'warn', medicineIds: [metformin.id], slot: 'suhoor' });
  });

  test('checks the minimum gap across slots and into the next day', () => {
    // A night-shift window: the fast runs 08:00 to 16:00, so the doses span 16 hours
    // and the gap into the next day is shorter than the gap inside the day.
    const shift = patientFastingWindow({ city: 'Doha', date, fastStart: '08:00', fastEnd: '16:00' });
    const nextShift = patientFastingWindow({ city: 'Doha', date: '2027-02-11', fastStart: '08:00', fastEnd: '16:00' });
    const withGap = (hours: number): RuleBook => ({
      ...ruleBook,
      rules: ruleBook.rules.map((rule) => rule.id === 'metformin' ? { ...rule, minGapHours: hours } : rule),
    });
    const twiceDaily: Medicine = { ...metformin, frequency: { timesPerDay: 2, source: 'patient-entered' } };
    const shiftContext = (rules: RuleBook): PlanCheckContext => ({
      ...checkContext, medicines: [twiceDaily], window: shift, nextWindow: nextShift, wakeTime: shift.maghrib, ruleBook: rules,
    });
    const lines = draftPlan(patient, [twiceDaily], shift, context).lines;
    expect(lines.map((line) => line.slot)).toEqual(['iftar', 'suhoor']);
    // Iftar 16:00, suhoor 07:15: 15 h 15 min apart. Suhoor 07:15 to the next iftar 16:00: 8 h 45 min.
    expect(checkPlan(version(lines), shiftContext(withGap(8))).issues.map((issue) => issue.code)).not.toContain('min-gap');
    expect(checkPlan(version(lines), shiftContext(withGap(10))).issues).toContainEqual({
      code: 'min-gap', severity: 'block', medicineIds: [twiceDaily.id], gapMinutes: 525, minGapMinutes: 600,
    });
    // The demo rules give no minimum gap, so the pharmacist sets it.
    expect(checkPlan(version(lines), shiftContext(ruleBook)).issues).toContainEqual({
      code: 'min-gap-unset', severity: 'warn', medicineIds: [twiceDaily.id], ruleId: 'metformin',
    });
  });

  test('flags a slot the rule does not allow and a slot outside the dose window', () => {
    const lines = draft().lines.map((line) =>
      line.medicineId === gliclazide.id && line.kind === 'scheduled' && line.slot !== null
        ? { ...line, slot: 'night' as const } : line);
    expect(checkPlan(version(lines), checkContext).issues).toContainEqual({
      code: 'slot-not-in-rule', severity: 'block', medicineIds: [gliclazide.id], slot: 'night', ruleId: 'sulfonylurea',
    });
    // Signed by a named pharmacist, the choice stands as a warning.
    const signed = lines.map((line) => line.medicineId === gliclazide.id ? resolveLine(line) : line);
    expect(checkPlan(version(signed), checkContext).issues).toContainEqual(expect.objectContaining({
      code: 'slot-not-in-rule', severity: 'warn',
    }));
    const afterFajr = parseUtcTime(new Date(Date.parse(window.nextFajr) + 60_000).toISOString().replace('.000Z', 'Z'));
    expect(checkPlan(version(draft().lines), { ...checkContext, suhoorMealTime: afterFajr }).issues).toContainEqual({
      code: 'slot-outside-window', severity: 'block', medicineIds: [metformin.id], slot: 'suhoor',
    });
  });
});

describe('checkPlan against adversarial console edits', () => {
  const gliclazideLine = () => {
    const line = draft().lines.find((entry) => entry.medicineId === gliclazide.id)!;
    if (line.kind !== 'scheduled') throw new Error('expected scheduled');
    return line;
  };

  test('a line that drops its Adjust label still needs a named pharmacist', () => {
    const relabelled = { ...gliclazideLine(), labels: ['move'] as const };
    expect(codes(checkPlan(version([relabelled]), checkContext), 'block')).toContain('needs-pharmacist');
  });

  test('a dose of zero, below zero, or not a number blocks approval', () => {
    for (const quantity of [0, -5, Number.NaN, Number.POSITIVE_INFINITY]) {
      const line = { ...gliclazideLine(), dose: { quantity, unit: 'prescribed-dose' } };
      expect(checkPlan(version([line]), checkContext).issues)
        .toContainEqual(expect.objectContaining({ code: 'invalid-dose', severity: 'block' }));
    }
  });

  test('dropping a dose blocks approval until a named pharmacist signs every line of that medicine', () => {
    const dropped = draft().lines.filter((line) => !(line.medicineId === metformin.id && line.slot === 'suhoor'));
    expect(checkPlan(version(dropped), checkContext).issues).toContainEqual({
      code: 'dose-count', severity: 'block', medicineIds: [metformin.id], prescribed: 3, scheduled: 2,
    });
    expect(codes(checkPlan(version(draft().lines), checkContext))).not.toContain('dose-count');
    const signed = dropped.map((line) => line.medicineId === metformin.id ? resolveLine(line) : line);
    expect(codes(checkPlan(version(signed), checkContext))).not.toContain('dose-count');
  });

  test('a rule swapped for another, an unknown slot, a deleted medicine, or an unknown medicine blocks', () => {
    const swapped = { ...gliclazideLine(), rule: { ruleId: 'metformin', ruleVersion: 1 }, labels: ['move'] as const };
    expect(codes(checkPlan(version([swapped]), { ...checkContext, medicines: [gliclazide] }), 'block')).toContain('rule-mismatch');
    const bogus = { ...gliclazideLine(), slot: 'bogus' } as unknown as PlanLine;
    expect(codes(checkPlan(version([bogus]), { ...checkContext, medicines: [gliclazide] }), 'block')).toContain('unknown-slot');
    const deleted = draft().lines.filter((line) => line.medicineId !== glargine.id);
    expect(checkPlan(version(deleted), checkContext).issues)
      .toContainEqual({ code: 'medicine-missing', severity: 'block', medicineIds: [glargine.id] });
    expect(codes(checkPlan(version(draft().lines), { ...checkContext, medicines: [] }), 'block')).toContain('unknown-medicine');
  });

  test('a line\'s copy of the frequency source cannot hide a patient-entered frequency', () => {
    const line = { ...gliclazideLine(), frequencySource: 'pharmacist-confirmed' as const };
    expect(codes(checkPlan(version([line]), { ...checkContext, medicines: [gliclazide] }), 'block')).toContain('patient-entered');
  });

  test('the fasting advice cannot be edited away from the score', () => {
    const edited = checkPlan(version(draft().lines, { kind: 'assessed', risk: 'low', score: 0 }), checkContext);
    expect(codes(edited, 'block')).toContain('fasting-advice-mismatch');
    expect(codes(checkPlan(version(draft().lines), checkContext))).not.toContain('fasting-advice-mismatch');
  });
});

describe('REVIEW e39deea', () => {
  const confirmedFrequency = (medicine: Medicine, timesPerDay: number): Medicine => ({
    ...medicine, frequency: { timesPerDay, source: 'pharmacist-confirmed' },
  });
  const scheduled = (medicine: Medicine, slot: 'iftar' | 'night' | 'suhoor', quantity: number, ruleId: string): PlanLine => ({
    kind: 'scheduled', medicineId: medicine.id, slot, dose: { quantity, unit: 'prescribed-dose' },
    labels: ['move'], rule: { ruleId, ruleVersion: 1 }, warnings: [],
    frequencySource: 'pharmacist-confirmed', signOff: null, prescriberDecision: null,
  });
  const signedFasting = () => {
    const fasting = draft().fasting;
    if (fasting.kind !== 'not-advised') throw new Error('expected not-advised');
    return { ...fasting, signOff };
  };

  test('issue 1: an edit that replaces a D17 line needs a named pharmacist', () => {
    // Metformin 3 times daily, and the patient answered "not my medicine" after "yes".
    const disowned = confirmedFrequency(metformin, 3);
    const answers: Confirmation[] = [
      ...confirmations.filter((entry) => entry.medicineId !== metformin.id),
      { kind: 'confirmed', medicineId: metformin.id, productId: 'metformin', confirmedAt },
      { kind: 'unconfirmed', medicineId: metformin.id, reason: 'patient said no' },
    ];
    expect(draftPlan(patient, [disowned], window, { ...context, confirmations: answers }).lines)
      .toMatchObject([{ kind: 'unscheduled', reason: 'not-confirmed' }]);
    const edited = [scheduled(disowned, 'iftar', 2, 'metformin'), scheduled(disowned, 'suhoor', 1, 'metformin')];
    const notConfirmed = { ...checkContext, medicines: [disowned], confirmations: answers };
    const unsigned = checkPlan(version(edited, signedFasting()), notConfirmed);
    expect(unsigned.approvable).toBe(false);
    expect(unsigned.issues).toContainEqual({
      code: 'unscheduled-resolved-unsigned', severity: 'block', medicineIds: [disowned.id],
    });
    const signed = edited.map(resolveLine);
    expect(codes(checkPlan(version(signed, signedFasting()), notConfirmed))).not.toContain('unscheduled-resolved-unsigned');

    // Bisoprolol 2 times daily: the beta-blocker rule has no pattern for it.
    const twice = confirmedFrequency(bisoprolol, 2);
    expect(draftPlan(patient, [twice], window, context).lines).toMatchObject([{ kind: 'unscheduled', reason: 'no-pattern' }]);
    const noPattern = [scheduled(twice, 'iftar', 1, 'beta-blocker'), scheduled(twice, 'night', 1, 'beta-blocker')];
    const result = checkPlan(version(noPattern, signedFasting()), { ...checkContext, medicines: [twice] });
    expect(result.approvable).toBe(false);
    expect(codes(result, 'block')).toContain('unscheduled-resolved-unsigned');
  });

  test('issue 2: only the slots of the pattern for this frequency are allowed', () => {
    // Once-daily metformin moved from iftar to suhoor, which only the twice-daily pattern uses.
    const once = confirmedFrequency(metformin, 1);
    const moved = checkPlan(version([scheduled(once, 'suhoor', 1, 'metformin')], signedFasting()), { ...checkContext, medicines: [once] });
    expect(moved.approvable).toBe(false);
    expect(moved.issues.filter((issue) => issue.code === 'slot-not-in-rule')).toEqual([
      { code: 'slot-not-in-rule', severity: 'block', medicineIds: [once.id], slot: 'suhoor', ruleId: 'metformin' },
      { code: 'slot-not-in-rule', severity: 'block', medicineIds: [once.id], slot: 'iftar', ruleId: 'metformin' },
    ]);
    // Twice-daily metformin with both doses at iftar.
    const twice = confirmedFrequency(metformin, 2);
    const bothAtIftar = [scheduled(twice, 'iftar', 1, 'metformin'), scheduled(twice, 'iftar', 1, 'metformin')];
    const merged = checkPlan(version(bothAtIftar, signedFasting()), { ...checkContext, medicines: [twice] });
    expect(merged.approvable).toBe(false);
    expect(codes(merged, 'block')).toEqual(['slot-not-in-rule']);
    // Signed by a named pharmacist, the same edit stands as a warning.
    const signed = checkPlan(version(bothAtIftar.map(resolveLine), signedFasting()), { ...checkContext, medicines: [twice] });
    expect(signed.approvable).toBe(true);
    expect(codes(signed, 'warn')).toContain('slot-not-in-rule');
    // The draft itself matches its pattern.
    expect(codes(checkPlan(version(draft().lines), checkContext))).not.toContain('slot-not-in-rule');
  });

  test('issue 3: a patient who is not fake gets no approvable plan while the health questions are unsigned', () => {
    const real = { ...patient, fake: false };
    const high = checkPlan(version([], signedFasting()), { ...checkContext, patient: real, medicines: [] });
    expect(high.approvable).toBe(false);
    expect(high.issues).toContainEqual({
      code: 'unsigned-clinical-input', severity: 'block', medicineIds: [], input: 'health-questions',
    });
    const low = riskScore({
      ...riskSeed.answers, treatment: ['nutrition-or-monotherapy'], nephropathy: 'egfr-above-60',
      'glucose-monitoring': 'as-indicated',
    });
    if (low.category !== 'low') throw new Error('expected low');
    const assessed = { kind: 'assessed', risk: 'low', score: low.score } as const;
    const lowReal = checkPlan(version([], assessed), { ...checkContext, patient: real, medicines: [], risk: low });
    expect(codes(lowReal, 'block')).toEqual(['unsigned-clinical-input']);
    expect(checkPlan(version([], assessed), { ...checkContext, medicines: [], risk: low }).approvable).toBe(true);
  });

  test('note: the fasting advice keeps its template id and label', () => {
    const edited = { ...signedFasting(), templateId: 'plan.line.move' };
    expect(codes(checkPlan(version(draft().lines, edited), checkContext), 'block')).toContain('fasting-advice-mismatch');
  });

  test('note: every rule class maps to band modes or is listed as having none', () => {
    for (const rule of ruleBook.rules) {
      expect(rule.drugClass in bandClasses || noBandClass.has(rule.drugClass), rule.drugClass).toBe(true);
    }
  });
});

// Keep the type of the fixture honest: a window from the engine, not a hand-made one.
const _windowType: FastingWindow = window;
void _windowType;
