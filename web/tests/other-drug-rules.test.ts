import { expect, test } from 'vitest';
import { parseMedicineId, parseUtcTime } from '../lib/contracts';
import type { Confirmation, Medicine, PharmacistSignOff, PlanLine } from '../lib/contracts/model';
import { ruleBook } from '../lib/contracts/rules';
import { checkPlan, draftPlan, fastingWindow, patientFastingWindow } from '../lib/engine';
import type { DraftContext, PlanCheckContext } from '../lib/engine';

const window = patientFastingWindow({ city: 'Doha', date: '2027-02-10', fastStart: '05:00', fastEnd: '18:00' });
const nextWindow = patientFastingWindow({ city: 'Doha', date: '2027-02-11', fastStart: '05:00', fastEnd: '18:00' });
const suhoorMealTime = parseUtcTime('2027-02-11T01:00:00Z');
const patient = { fake: true };
const risk: DraftContext['risk'] = { category: 'low', score: 0, factors: [] };
const missing = { value: null, reason: 'Synthetic test input.' } as const;
const signOff: PharmacistSignOff = {
  pharmacistId: 'fake-pharmacist', pharmacistName: 'Fake Pharmacist', signedAt: window.maghrib,
};

function planFor(productId: string, timesPerDay: number | null) {
  const medicine: Medicine = {
    id: parseMedicineId('00000000-0000-4000-8000-000000000016'), productId,
    activeIngredient: missing, strength: missing, form: missing,
    frequency: timesPerDay === null ? missing : { timesPerDay, source: 'pharmacist-confirmed' },
    photo: missing, matchConfidence: missing, tagId: missing,
  };
  const confirmations: Confirmation[] = [{
    kind: 'confirmed', medicineId: medicine.id, productId, confirmedAt: window.maghrib,
  }];
  const medicines = [medicine];
  const context: PlanCheckContext = {
    patient, medicines, confirmations, risk, window, nextWindow, suhoorMealTime,
    wakeTime: parseUtcTime('2027-02-11T00:30:00Z'),
  };
  const draft = draftPlan(patient, medicines, window, { confirmations, risk, fastAnyway: false });
  return { draft, context };
}

test.each([
  ['premixed-human-insulin', 2, 'prescriber'],
  ['insulin-aspart', 3, 'prescriber'],
  ['dapagliflozin', 1, 'move'],
  ['sitagliptin', 1, 'move'],
  ['hydrochlorothiazide', 1, 'move'],
  ['amlodipine', 1, 'move'],
  ['atorvastatin', 1, 'move'],
  ['levothyroxine', 1, 'move'],
  ['omeprazole', 1, 'move'],
  ['levetiracetam', 2, 'move'],
  ['carbamazepine', 3, 'prescriber'],
  ['paracetamol', 3, 'move'],
  ['ibuprofen', 3, 'adjust'],
  ['warfarin', 1, 'adjust'],
] as const)('drafts %s at frequency %i with %s', (productId, frequency, label) => {
  const { draft } = planFor(productId, frequency);
  expect(draft.lines.length).toBeGreaterThan(0);
  for (const line of draft.lines) expect(line.labels).toEqual([label]);
});

test('applies disjoint frequency selectors to a single antiepileptic ATC code', () => {
  const twice = planFor('carbamazepine', 2);
  expect(twice.draft.lines.map((line) => [line.slot, line.labels])).toEqual([
    ['iftar', ['move']], ['suhoor', ['move']],
  ]);
  expect(twice.draft.lines[0]).toMatchObject({ warnings: ['console.rule.antiepileptic.review-gap'] });
  expect(checkPlan(twice.draft, twice.context).approvable).toBe(true);
  expect(planFor('carbamazepine', 3).draft.lines).toMatchObject([
    { kind: 'waiting-for-prescriber', slot: null, dose: null, labels: ['prescriber'] },
  ]);
  expect(planFor('carbamazepine', 1).draft.lines).toMatchObject([
    { kind: 'unscheduled', slot: null, dose: null, labels: null },
  ]);
  expect(ruleBook.rules.find((rule) => rule.id === 'antiepileptic-twice-daily')?.minGapHours)
    .toMatchObject({ value: null });
});

test.each(['levothyroxine', 'omeprazole'])('requires a pharmacist-set pre-suhoor offset for %s', (productId) => {
  const { draft, context } = planFor(productId, 1);
  const [line] = draft.lines;
  expect(line).toMatchObject({
    kind: 'scheduled', slot: 'suhoor', timing: { kind: 'before-meal', minutes: { value: null } },
  });
  if (line.kind !== 'scheduled' || line.slot !== 'suhoor') throw new Error('Expected a suhoor line');
  const check = (lines: typeof draft.lines) => checkPlan({ ...draft, lines }, context);
  expect(check([line])).toMatchObject({ approvable: false, issues: expect.arrayContaining([
    expect.objectContaining({ code: 'before-meal-timing-unset', severity: 'block' }),
  ]) });
  const timed = { ...line, timing: { kind: 'before-meal', minutes: 10 } } as const;
  expect(check([timed]).approvable).toBe(false);
  expect(check([{ ...timed, signOff }]).approvable).toBe(true);
  expect(check([{ ...line, signOff, timing: undefined }]).approvable).toBe(false);
  expect(check([{ ...timed, timing: { ...timed.timing, minutes: 31 }, signOff }]).issues)
    .toContainEqual(expect.objectContaining({ code: 'suhoor-before-wake', severity: 'block' }));
});

test.each([
  ['sitagliptin', 1, 'move', []],
  ['paracetamol', 3, 'move', []],
  ['ibuprofen', 3, 'adjust', ['console.rule.nsaid.stomach-kidney-risk']],
] as const)('leaves placement to the pharmacist for %s', (productId, frequency, label, warnings) => {
  const { draft, context } = planFor(productId, frequency);
  expect(draft.lines).toMatchObject([
    {
      kind: 'waiting-for-pharmacist', slot: null, dose: null, labels: [label], warnings,
      reason: 'rule-leaves-timing-to-pharmacist',
    },
  ]);
  expect(checkPlan(draft, context).approvable).toBe(false);
});

test('requires pharmacist sign-off and preserves the dose count when placing sitagliptin', () => {
  const { draft, context } = planFor('sitagliptin', 1);
  const [line] = draft.lines;
  if (line.kind !== 'waiting-for-pharmacist') throw new Error('Expected pharmacist placement');
  const placed = {
    ...line, kind: 'scheduled', slot: 'night', dose: { quantity: 1, unit: 'prescribed-dose' },
    timing: undefined, frequencySource: 'pharmacist-confirmed', signOff, prescriberDecision: null,
  } as const;
  const check = (lines: typeof draft.lines) => checkPlan({ ...draft, lines }, context);
  expect(check([{ ...placed, signOff: null }]).approvable).toBe(false);
  expect(check([placed]).approvable).toBe(true);
  expect(check([{ ...placed, dose: { ...placed.dose, quantity: 2 } }]).approvable).toBe(false);
  const half = { ...placed, dose: { ...placed.dose, quantity: 0.5 } };
  expect(check([half, { ...half, slot: 'iftar' }]).issues).toContainEqual(expect.objectContaining({
    code: 'once-daily-dose', severity: 'block',
  }));
  expect(check([{ ...placed, dose: { ...placed.dose, unit: 'mg' } }]).approvable).toBe(false);
});

test.each(['paracetamol', 'ibuprofen'])('keeps the pharmacist-entered doses of %s at distinct times', (productId) => {
  const { draft, context } = planFor(productId, 3);
  const [line] = draft.lines;
  if (line.kind !== 'waiting-for-pharmacist') throw new Error('Expected pharmacist placement');
  const placed = {
    ...line, kind: 'scheduled', slot: 'iftar', dose: { quantity: 1, unit: 'prescribed-dose' },
    timing: undefined, frequencySource: 'pharmacist-confirmed', signOff, prescriberDecision: null,
  } as const;
  const check = (lines: typeof draft.lines) => checkPlan({ ...draft, lines }, context);
  expect(check([placed, { ...placed, slot: 'night' }, { ...placed, slot: 'suhoor' }]).approvable).toBe(true);
  expect(check([placed, placed, placed]).issues).toContainEqual(expect.objectContaining({
    code: 'doses-must-be-spread', severity: 'block',
  }));
  expect(check([{ ...placed, dose: { ...placed.dose, quantity: 3 } }]).issues)
    .toContainEqual(expect.objectContaining({ code: 'doses-must-be-spread', severity: 'block' }));
});

test('blocks diuretics at suhoor even with pharmacist sign-off', () => {
  const { draft, context } = planFor('hydrochlorothiazide', 1);
  const [line] = draft.lines;
  if (line.kind !== 'scheduled' || line.slot !== 'iftar') throw new Error('Expected an iftar line');
  expect(checkPlan({ ...draft, lines: [{ ...line, slot: 'suhoor', signOff }] }, context).issues)
    .toContainEqual(expect.objectContaining({ code: 'timing-not-in-rule', slot: 'suhoor', severity: 'block' }));
});

test('checks a signed warfarin clock time across the timetable', () => {
  const { draft, context } = planFor('warfarin', 1);
  const [line] = draft.lines;
  expect(line).toMatchObject({
    kind: 'waiting-for-pharmacist', slot: null, labels: ['adjust'],
    timing: { kind: 'fixed-clock', localTime: { value: null }, timeZone: 'Asia/Qatar' },
    warnings: ['console.rule.warfarin.inr-check'],
  });
  expect(checkPlan(draft, context).approvable).toBe(false);
  if (line.kind !== 'waiting-for-pharmacist') throw new Error('Expected pharmacist placement');
  const at = (localTime: string, timeZone = 'Asia/Qatar') => checkPlan({ ...draft, lines: [{
    ...line, kind: 'scheduled', slot: null, dose: { quantity: 1, unit: 'prescribed-dose' },
    timing: { kind: 'fixed-clock', localTime, timeZone },
    frequencySource: 'pharmacist-confirmed', signOff, prescriberDecision: null,
  }] }, {
    ...context, window: fastingWindow('Doha', window.date), nextWindow: fastingWindow('Doha', nextWindow.date),
    suhoorMealTime: null,
  });
  expect(at('22:00').approvable).toBe(true);
  expect(at('02:00').approvable).toBe(true);
  expect(at('17:35').issues).toContainEqual(expect.objectContaining({
    code: 'fixed-clock-outside-window', severity: 'block', date: expect.stringMatching(/^2027-03/),
  }));
  expect(at('17:40').issues).toContainEqual(expect.objectContaining({
    code: 'fixed-clock-outside-window', severity: 'block', date: '2027-03-11',
  }));
  expect(at('22:00', 'UTC').approvable).toBe(false);
});

type ClockLineSource = Pick<Extract<PlanLine, { kind: 'waiting-for-pharmacist' }>,
  'medicineId' | 'labels' | 'rule' | 'warnings'>;

function clockLine({ medicineId, labels, rule, warnings }: ClockLineSource, localTime: string): PlanLine {
  return {
    medicineId, labels, rule, warnings, kind: 'scheduled', slot: null, dose: { quantity: 1, unit: 'prescribed-dose' },
    timing: { kind: 'fixed-clock', localTime, timeZone: 'Asia/Qatar' },
    frequencySource: 'pharmacist-confirmed', signOff, prescriberDecision: null,
  };
}

test.each([
  { productId: 'paracetamol', labels: ['move'], invalidCount: 4, code: 'dose-count' },
  { productId: 'warfarin', labels: ['adjust'], invalidCount: 3, code: 'invalid-fixed-dose' },
] as const)('resolving D17 preserves the known dose count for $productId', ({ productId, labels, invalidCount, code }) => {
  const times = ['18:30', '22:00', '01:00', '04:00'];
  const check = (frequency: number | null, count: number) => {
    const { draft, context } = planFor(productId, frequency);
    const [line] = draft.lines;
    expect(line).toMatchObject({ kind: 'unscheduled', reason: frequency === null ? 'no-frequency' : 'no-pattern' });
    const source = { medicineId: line.medicineId, labels, rule: { ruleId: productId, ruleVersion: 1 }, warnings: [] };
    const lines = times.slice(0, count).map((time) => clockLine(source, time));
    return checkPlan({ ...draft, lines }, context);
  };
  expect(check(2, 2).approvable).toBe(true);
  for (const count of [1, invalidCount]) {
    expect(check(2, count).issues).toContainEqual(expect.objectContaining({ code, severity: 'block' }));
  }
  expect(check(null, 2).approvable).toBe(true);
});

test('checks warfarin against the patient’s night-shift windows', () => {
  const { draft, context } = planFor('warfarin', 1);
  const [line] = draft.lines;
  if (line.kind !== 'waiting-for-pharmacist') throw new Error('Expected pharmacist placement');
  const shifted = (date: string) => patientFastingWindow({ city: 'Doha', date, fastStart: '20:00', fastEnd: '08:00' });
  const shiftContext = { ...context, window: shifted(window.date), nextWindow: shifted(nextWindow.date) };
  const at = (time: string) => checkPlan({ ...draft, lines: [clockLine(line, time)] }, shiftContext);
  expect(at('13:00').approvable).toBe(true);
  expect(at('22:00').issues).toContainEqual(expect.objectContaining({
    code: 'fixed-clock-outside-window', date: window.date, severity: 'block',
  }));
});

test.each(['paracetamol', 'ibuprofen'])('checks four pharmacist-set times for %s', (productId) => {
  const { draft, context } = planFor(productId, 4);
  const [line] = draft.lines;
  if (line.kind !== 'waiting-for-pharmacist') throw new Error('Expected pharmacist placement');
  const at = (times: readonly string[]) => checkPlan({ ...draft, lines: times.map((time) => clockLine(line, time)) }, context);
  expect(at(['18:30', '22:00', '01:00', '04:00']).approvable).toBe(true);
  expect(at(['18:30', '22:00', '01:00', '01:00']).issues).toContainEqual(expect.objectContaining({
    code: 'doses-must-be-spread', severity: 'block',
  }));
  expect(at(['18:30', '22:00', '01:00', '06:00']).issues).toContainEqual(expect.objectContaining({
    code: 'fixed-clock-outside-window', severity: 'block',
  }));
});

test.each([[2, 'no-pattern'], [null, 'no-frequency']] as const)(
  'lets a named pharmacist resolve D17 frequency %s using the matching ATC rule', (frequency, reason) => {
    const { draft, context } = planFor('omeprazole', frequency);
    const [line] = draft.lines;
    expect(line).toMatchObject({ kind: 'unscheduled', reason });
    const placed = {
      kind: 'scheduled', medicineId: line.medicineId, slot: 'iftar', dose: { quantity: 1, unit: 'prescribed-dose' },
      labels: ['move'], rule: { ruleId: 'proton-pump-inhibitor', ruleVersion: 1 }, warnings: [],
      frequencySource: 'pharmacist-confirmed', signOff, prescriberDecision: null,
    } as const;
    const check = (lines: readonly PlanLine[]) => checkPlan({ ...draft, lines }, context);
    expect(check([placed, { ...placed, slot: 'suhoor' }]).approvable).toBe(true);
    expect(check([{ ...placed, signOff: null }, { ...placed, slot: 'suhoor', signOff: null }]).issues)
      .toContainEqual(expect.objectContaining({ code: 'unscheduled-resolved-unsigned', severity: 'block' }));
    expect(check([{ ...placed, rule: { ruleId: 'antiepileptic-twice-daily', ruleVersion: 1 } }]).issues)
      .toContainEqual(expect.objectContaining({ code: 'rule-mismatch', severity: 'block' }));
  },
);

test('keeps the matching frequency selector on a scheduled antiepileptic draft', () => {
  const { draft, context } = planFor('carbamazepine', 2);
  const lines = draft.lines.map((line): PlanLine => line.kind !== 'scheduled' ? line : ({
    ...line, signOff, rule: { ruleId: 'antiepileptic-frequent', ruleVersion: 1 },
    prescriberDecision: { prescriberName: 'Fake Prescriber', recordedBy: signOff },
  }));
  expect(checkPlan({ ...draft, lines }, context).issues)
    .toContainEqual(expect.objectContaining({ code: 'rule-mismatch', severity: 'block' }));
});
