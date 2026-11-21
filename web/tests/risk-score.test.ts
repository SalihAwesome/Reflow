// U12 check. Sources for the expected values:
// - Points: IDF-DAR 2026, Fig. 1, page 5 (Afandi et al. 2025, DOI 10.1055/s-0045-1813010),
//   copied as text in docs/verified-facts.md.
// - Categories: same paper, Fig. 2, page 6.
// - Edge cases: plan default D22. Abu Khalid's answers: plan default D23.
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import idfDar from '../generated/shared/clinical/idf-dar.json';
import questions from '../generated/shared/clinical/questions.json';
import abuKhalid from '../../supabase/seed/fake-risk-answers.json';
import { fastingWindow, openCase, type DraftContext } from '../lib/engine';
import { answerForValue, loadIdfDar, riskScore, type RiskAnswers } from '../lib/engine/risk';
import { fromQuestionAnswers, healthQuestions, loadQuestions, redFlags } from '../lib/engine/red-flags';
import { renderTemplate } from '../lib/messages';
import type { Patient, RiskAssessment } from '../lib/contracts/model';
import { compareWithFacts, type IdfDarJson } from './idf-dar-facts';

const facts = readFileSync(new URL('../../docs/verified-facts.md', import.meta.url), 'utf8');

// Every element answered with its 0-point answer (Fig. 1, page 5). The pregnancy "no"
// answer is a plan default: Fig. 1 lists only "Yes", and its caption sums the points.
const zero: RiskAnswers = {
  'pregnancy': 'no',
  'diabetes-type': 'type-2-or-other',
  'duration': 'less-than-10-years',
  'treatment': ['nutrition-or-monotherapy'],
  'hypoglycemia': 'none-in-4-weeks',
  'a1c': 'below-7.5',
  'glucose-monitoring': 'as-indicated',
  'hyperglycemic-emergencies': 'none-in-6-months',
  'macrovascular': 'none',
  'nephropathy': 'egfr-above-60',
  'other-microvascular': 'zero',
  'cognition-frailty': 'normal',
  'physical-labor': 'low',
  'fasting-education': 'yes',
  'fasting-hours': 'less-than-16',
};

const scored = (answers: RiskAnswers) => {
  const result = riskScore(answers);
  return { score: result.score, category: result.category };
};

test('Abu Khalid with the D23 answers scores 7.0, high (Fig. 1 p. 5, Fig. 2 p. 6)', () => {
  expect(abuKhalid.fake).toBe(true);
  const result = riskScore(abuKhalid.answers as RiskAnswers);
  expect(result).toMatchObject({ score: 7, category: 'high' });
  if (result.category === 'incomplete') throw new Error('expected a complete score');
  const points = Object.fromEntries(result.factors.map((factor) => [factor.id, factor.points]));
  expect(points).toEqual({
    'pregnancy': 0, 'diabetes-type': 0, 'duration': 0.5, 'treatment': 1.5,
    'hypoglycemia': 0.5, 'a1c': 0.5, 'glucose-monitoring': 1,
    'hyperglycemic-emergencies': 0, 'macrovascular': 0, 'nephropathy': 2,
    'other-microvascular': 0, 'cognition-frailty': 0, 'physical-labor': 0,
    'fasting-education': 1, 'fasting-hours': 0,
  });
});

test('every 0-point answer totals 0, low (Fig. 2 p. 6), as a shared RiskAssessment', () => {
  const assessment: RiskAssessment = riskScore(zero);
  expect(assessment).toMatchObject({ score: 0, category: 'low' });
});

test('3 is low (Fig. 2 p. 6: low is 0 to 3)', () => {
  // 3 microvascular complications: 3 points (Fig. 1 p. 5).
  expect(scored({ ...zero, 'other-microvascular': 'three' })).toEqual({ score: 3, category: 'low' });
});

test('3.25 is moderate (D22: Fig. 2 p. 6 places 3.25 in no category)', () => {
  // 3 microvascular complications (3) + 2 or more non-insulin, non-sulfonylurea drugs (0.25).
  expect(scored({
    ...zero, 'other-microvascular': 'three', 'treatment': ['two-or-more-non-insulin-non-su'],
  })).toEqual({ score: 3.25, category: 'moderate' });
});

test('3.5 is moderate (Fig. 2 p. 6: moderate is 3.5 to 6)', () => {
  // DKA or HHS in the last month: 3.5 (Fig. 1 p. 5).
  expect(scored({ ...zero, 'hyperglycemic-emergencies': 'last-month' }))
    .toEqual({ score: 3.5, category: 'moderate' });
});

test('6 is moderate (Fig. 2 p. 6: moderate is 3.5 to 6)', () => {
  // Mild to moderate frailty (4) + 2 microvascular complications (2), Fig. 1 p. 5.
  expect(scored({ ...zero, 'cognition-frailty': 'mild-to-moderate-frailty', 'other-microvascular': 'two' }))
    .toEqual({ score: 6, category: 'moderate' });
});

test('6.25 is high (Fig. 2 p. 6: high is above 6)', () => {
  expect(scored({
    ...zero, 'cognition-frailty': 'mild-to-moderate-frailty', 'other-microvascular': 'two',
    'treatment': ['two-or-more-non-insulin-non-su'],
  })).toEqual({ score: 6.25, category: 'high' });
});

test('CGM with nothing else scores -0.5, low (Fig. 1 p. 5; D22: below 0 is low)', () => {
  expect(scored({ ...zero, 'glucose-monitoring': 'cgm' })).toEqual({ score: -0.5, category: 'low' });
});

test('treatment answers add up (Fig. 1 p. 5: select all that are relevant)', () => {
  // Standard basal insulin (1) + modern sulfonylurea (0.5).
  expect(scored({ ...zero, 'treatment': ['standard-basal-insulin', 'modern-sulfonylurea'] }))
    .toEqual({ score: 1.5, category: 'low' });
});

test('a missing HbA1c gives incomplete, even when the partial total is 1', () => {
  // Type 1 diabetes: 1 point (Fig. 1 p. 5). Every other element is 0.
  const answers: RiskAnswers = { ...zero, 'diabetes-type': 'type-1-or-lada' };
  delete (answers as Record<string, unknown>)['a1c'];
  const result = riskScore(answers);
  expect(result.category).toBe('incomplete');
  expect(result.score).toBeNull();
  if (result.category !== 'incomplete') throw new Error('expected incomplete');
  expect(result.missing).toEqual(['a1c']);
  expect(result.factors.reduce((sum, factor) => sum + factor.points, 0)).toBe(1);
});

test('an empty treatment list counts as missing', () => {
  expect(riskScore({ ...zero, 'treatment': [] }).category).toBe('incomplete');
});

test('an unknown element or answer fails loudly', () => {
  expect(() => riskScore({ ...zero, 'a1c': 'below-7' })).toThrow(/a1c/);
  expect(() => riskScore({ ...zero, 'ramadan-experience': 'yes' })).toThrow(/ramadan-experience/);
  expect(() => riskScore({ ...zero, 'a1c': ['below-7.5'] })).toThrow(/a1c/);
});

test('a value on a shared band edge takes the band with more points (D22)', () => {
  // eGFR 45 sits in "30-45" (4) and "45-60" (2), Fig. 1 p. 5.
  expect(answerForValue('nephropathy', 45, 'mL/min')).toBe('egfr-30-to-45');
});

test('every printed band edge follows its symbol in Fig. 1 p. 5', () => {
  const cases: [string, number, string, string][] = [
    ['nephropathy', 29.9, 'mL/min', 'egfr-below-30'],
    ['nephropathy', 30, 'mL/min', 'egfr-30-to-45'],
    ['nephropathy', 45.1, 'mL/min', 'egfr-45-to-60'],
    ['nephropathy', 60, 'mL/min', 'egfr-45-to-60'],
    ['nephropathy', 60.1, 'mL/min', 'egfr-above-60'],
    ['a1c', 7.4, '%', 'below-7.5'],
    ['a1c', 7.5, '%', '7.5-to-9'],
    ['a1c', 9, '%', '7.5-to-9'],
    ['a1c', 9.1, '%', 'above-9'],
    ['duration', 9.9, 'years', 'less-than-10-years'],
    ['duration', 10, 'years', '10-to-20-years'],
    ['duration', 20, 'years', '10-to-20-years'],
    ['duration', 20.1, 'years', 'more-than-20-years'],
    ['fasting-hours', 15.9, 'hours', 'less-than-16'],
    ['fasting-hours', 16, 'hours', '16-or-more'],
  ];
  for (const [element, value, unit, answer] of cases) {
    expect(answerForValue(element, value, unit), element + ' ' + value).toBe(answer);
  }
});

test('a measured value needs its unit and a real, non-negative number', () => {
  expect(() => answerForValue('a1c', 64, 'mmol/mol')).toThrow(/takes %/);
  expect(() => answerForValue('nephropathy', -5, 'mL/min')).toThrow();
  expect(() => answerForValue('a1c', Number.NaN, '%')).toThrow();
  expect(() => answerForValue('macrovascular', 1, 'mL/min')).toThrow(/no measured value/);
});

test('a null answer, as "I don\'t know" gives, counts as missing', () => {
  const result = riskScore({ ...zero, 'nephropathy': null, 'treatment': null });
  expect(result).toMatchObject({ category: 'incomplete', score: null, missing: ['treatment', 'nephropathy'] });
});

test('shared/clinical/idf-dar.json matches docs/verified-facts.md', () => {
  expect(loadIdfDar(idfDar).success).toBe(true);
  expect(compareWithFacts(idfDar as IdfDarJson, facts)).toEqual([]);
});

test('a JSON value that differs from docs/verified-facts.md fails', () => {
  const changedPoints = structuredClone(idfDar) as IdfDarJson & typeof idfDar;
  const nephropathy = changedPoints.elements.find((element) => element.id === 'nephropathy')!;
  nephropathy.answers.find((answer) => answer.id === 'egfr-45-to-60')!.points = 1.5;
  expect(compareWithFacts(changedPoints, facts))
    .toEqual(['points differ for 10a / eGFR 45 to 60 mL/min: facts 2, JSON 1.5']);

  const changedCategory = structuredClone(idfDar) as IdfDarJson & typeof idfDar;
  changedCategory.categories.find((category) => category.id === 'moderate')!.min = 3.25;
  expect(compareWithFacts(changedCategory, facts)).toEqual(['category differs: moderate']);

  const changedSelect = structuredClone(idfDar) as IdfDarJson & typeof idfDar;
  changedSelect.elements.find((element) => element.id === 'hypoglycemia')!.select = 'many';
  expect(compareWithFacts(changedSelect, facts)).toEqual(['select differs for element 5']);

  const extraAnswer = structuredClone(idfDar) as IdfDarJson & typeof idfDar;
  extraAnswer.elements[0].answers.push({ id: 'x', text: 'Ramadan experience', points: 1, page: 5 } as never);
  expect(compareWithFacts(extraAnswer, facts)).toEqual(['not in verified-facts.md: 1 / Ramadan experience']);

  const extraDefault = structuredClone(idfDar) as IdfDarJson & typeof idfDar;
  extraDefault.elements[9].answers.push(
    { id: 'unsure', text: 'Unsure', points: -2, status: 'default', reason: 'x' } as never,
  );
  expect(compareWithFacts(extraDefault, facts)).toEqual(['unexpected default answer: 10a / Unsure']);

  // A second answer with the same text must not hide a changed value (REVIEW afd7130, issue 1).
  const duplicate = structuredClone(idfDar) as IdfDarJson & typeof idfDar;
  const education = duplicate.elements.find((element) => element.id === 'fasting-education')!;
  education.answers.find((answer) => answer.id === 'yes')!.points = 5;
  education.answers.push({ id: 'yes-dup', text: 'Yes', points: 0, page: 5 } as never);
  expect(compareWithFacts(duplicate, facts)).toEqual([
    'duplicate answer in JSON: 13 / Yes',
    'points differ for 13 / Yes: facts 0, JSON 5',
  ]);
  expect(loadIdfDar(duplicate).success).toBe(false);

  const row = '| 13. Fasting focused education | Yes | 0 |';
  expect(compareWithFacts(idfDar as IdfDarJson, facts.replace(row, row + '\n' + row)))
    .toEqual(['duplicate row in verified-facts.md: 13 / Yes']);
  expect(() => compareWithFacts(idfDar as IdfDarJson, facts.replace(row, '| 13. Fasting focused education | Yes |  |')))
    .toThrow(/Bad points/);

  const swappedIds = structuredClone(idfDar) as IdfDarJson & typeof idfDar;
  [swappedIds.elements[0].id, swappedIds.elements[1].id] = [swappedIds.elements[1].id, swappedIds.elements[0].id];
  expect(compareWithFacts(swappedIds, facts))
    .toEqual(['element id differs: diabetes-type', 'element id differs: pregnancy']);
});

test('the loader rejects a 2021 point, an unknown field, and a default without a reason', () => {
  const clone = () => structuredClone(idfDar) as typeof idfDar;
  const wrongVersion = { ...clone(), version: '2021' };
  expect(loadIdfDar(wrongVersion).success).toBe(false);
  expect(loadIdfDar({ ...clone(), unknown: true }).success).toBe(false);
  const noReason = clone();
  const pregnancyNo = noReason.elements[0].answers.find((answer) => answer.id === 'no') as Record<string, unknown>;
  delete pregnancyNo.reason;
  expect(loadIdfDar(noReason).success).toBe(false);
  const gap = clone();
  gap.categories[2].above = 6.5;
  expect(loadIdfDar(gap).success).toBe(false);
});

const patient = (conditions: readonly string[]): Patient => ({
  id: 'synthetic-patient',
  language: 'en',
  city: 'Doha',
  conditions,
  ageYears: { value: null, reason: 'synthetic test input' },
  weightKg: { value: null, reason: 'synthetic test input' },
  caregiverId: { value: null, reason: 'synthetic test input' },
  consents: [],
  fake: true,
});

const answered = ['answered:pregnancy', 'answered:red-flags'];
// U15 gave draftPlan, and so openCase, the confirmations and the risk score.
const draftContext: DraftContext = { confirmations: [], risk: riskScore(abuKhalid.answers), fastAnyway: false };

test('redFlags reads the red-flag conditions the patient answered', () => {
  expect(redFlags(patient(['pregnancy', 'type-2-diabetes']), [])).toEqual(['pregnancy']);
  expect(redFlags(patient(['uncontrolled-epilepsy', 'severe-kidney-disease']), []))
    .toEqual(['uncontrolled-epilepsy', 'severe-kidney-disease']);
  expect(redFlags(patient([]), [])).toEqual([]);
});

test('a red flag opens a review case and yields no draft plan', () => {
  const window = fastingWindow('Doha', '2027-02-10');
  const flagged = openCase(patient(['advanced-parkinsons-frequent-doses']), [], window, draftContext);
  expect(flagged).toEqual({
    kind: 'review-case', reason: 'red-flag', redFlags: ['advanced-parkinsons-frequent-doses'], draft: null,
  });
  const clear = openCase(patient(answered), [], window, draftContext);
  expect(clear.kind).toBe('draft');
  expect(clear.draft?.status).toBe('draft');
});

test('a red flag from a fully answered questionnaire still yields no draft', () => {
  // REVIEW afd7130, issue 2: both red-flag questions answered, so every marker is present.
  const window = fastingWindow('Doha', '2027-02-10');
  const cases: [Parameters<typeof fromQuestionAnswers>[0], string[]][] = [
    [{ 'pregnancy': 'yes', 'red-flags': ['none'] }, ['pregnancy']],
    [{ 'pregnancy': 'no', 'red-flags': ['uncontrolled-epilepsy'] }, ['uncontrolled-epilepsy']],
  ];
  for (const [picked, flags] of cases) {
    const { conditions } = fromQuestionAnswers(picked);
    expect(conditions).toEqual(expect.arrayContaining(answered));
    expect(openCase(patient(conditions), [], window, draftContext))
      .toEqual({ kind: 'review-case', reason: 'red-flag', redFlags: flags, draft: null });
  }
});

test('an unanswered question that can set a red flag opens a review case, not a draft', () => {
  const window = fastingWindow('Doha', '2027-02-10');
  const unanswered = { kind: 'review-case', reason: 'red-flags-unanswered', redFlags: [], draft: null };
  expect(openCase(patient([]), [], window, draftContext)).toEqual(unanswered);
  // "None of these" on the checklist, but the pregnancy question left out.
  const noPregnancy = fromQuestionAnswers({ 'red-flags': ['none'] });
  expect(openCase(patient(noPregnancy.conditions), [], window, draftContext)).toEqual(unanswered);
  const noChecklist = fromQuestionAnswers({ 'pregnancy': 'no', 'red-flags': null });
  expect(openCase(patient(noChecklist.conditions), [], window, draftContext)).toEqual(unanswered);
});

test('the picked answers become IDF-DAR answers and conditions', () => {
  const none = fromQuestionAnswers({ 'pregnancy': 'no', 'nephropathy': 'egfr-45-to-60', 'red-flags': ['none'] });
  expect(none).toEqual({
    riskAnswers: { 'pregnancy': 'no', 'nephropathy': 'egfr-45-to-60' },
    conditions: ['answered:pregnancy', 'answered:red-flags'],
  });

  const flagged = fromQuestionAnswers({
    'pregnancy': 'yes', 'a1c': 'dont-know', 'red-flags': ['uncontrolled-epilepsy'],
  });
  expect(flagged).toEqual({
    riskAnswers: { 'pregnancy': 'yes', 'a1c': null },
    conditions: ['pregnancy', 'answered:pregnancy', 'uncontrolled-epilepsy', 'answered:red-flags'],
  });
  expect(redFlags(patient(flagged.conditions), [])).toEqual(['pregnancy', 'uncontrolled-epilepsy']);
  expect(riskScore({ ...zero, ...flagged.riskAnswers }).category).toBe('incomplete');

  // The red-flag question left out: no marker for it, so openCase sends the case to the pharmacist.
  expect(fromQuestionAnswers({ 'pregnancy': 'no' }).conditions).toEqual(['answered:pregnancy']);
});

test('the answer mapping rejects contradictions and unknown ids', () => {
  expect(() => fromQuestionAnswers({ 'red-flags': ['none', 'severe-kidney-disease'] })).toThrow(/exclusive/);
  expect(() => fromQuestionAnswers({ 'a1c': ['below-7.5'] })).toThrow(/one answer/);
  expect(() => fromQuestionAnswers({ 'a1c': 'below-7' })).toThrow(/below-7/);
  expect(() => fromQuestionAnswers({ 'ramadan-experience': 'yes' })).toThrow(/ramadan-experience/);
});

test('"first that applies" questions list their answers from most to fewest points', () => {
  for (const id of ['hypoglycemia', 'cognition-frailty']) {
    const question = healthQuestions.questions.find((entry) => entry.id === id)!;
    const element = idfDar.elements.find((entry) => entry.id === id)!;
    const points = question.answers.flatMap((answer) => {
      const option = element.answers.find((entry) => entry.id === answer.idfDarAnswer);
      return option ? [option.points] : [];
    });
    expect(points, id).toEqual([...points].sort((a, b) => b - a));
    expect(renderTemplate('questions.' + id, {}, 'en'), id).toMatch(/first answer that applies/);
  }
});

test('the 14 health questions load and map onto the IDF-DAR answers', () => {
  const loaded = loadQuestions(questions);
  expect(loaded.success).toBe(true);
  if (!loaded.success) return;
  const { data } = loaded;
  // The brief asks 8 to 12. The repo owner chose 14 on 2026-11-21.
  expect(data.questions.length).toBe(14);

  const elements = new Map(idfDar.elements.map((element) => [element.id, element]));
  const asked = new Set<string>();
  for (const question of data.questions) {
    if (question.idfDarElement === null) continue;
    const element = elements.get(question.idfDarElement);
    expect(element, question.id).toBeDefined();
    asked.add(question.idfDarElement);
    const offered = new Set<string>();
    for (const answer of question.answers) {
      if (answer.idfDarAnswer === undefined) continue;
      if (typeof answer.idfDarAnswer === 'string') {
        expect(element!.answers.map((option) => option.id), answer.id).toContain(answer.idfDarAnswer);
        offered.add(answer.idfDarAnswer);
      }
    }
    // The patient can pick every answer of the element.
    expect([...offered].sort(), question.id).toEqual(element!.answers.map((option) => option.id).sort());
  }
  // Treatment comes from the confirmed medicines, fasting hours from the fasting window.
  const derived = data.derivedElements.map((entry) => entry.element);
  expect([...asked, ...derived].sort()).toEqual([...elements.keys()].sort());

  const flagIds = data.redFlags.map((flag) => flag.id);
  const flagAnswers = data.questions.flatMap((question) => question.answers)
    .flatMap((answer) => answer.condition ?? []);
  expect([...new Set(flagAnswers)].sort()).toEqual([...flagIds].sort());
  for (const flag of data.redFlags) expect(flag).toMatchObject({ status: 'clinical-draft', reviewer: null });
});

test('the question loader rejects a multi-answer question on an IDF-DAR element', () => {
  const many = structuredClone(questions);
  many.questions.find((question) => question.id === 'a1c')!.select = 'many';
  expect(loadQuestions(many).success).toBe(false);
});

test('the question loader rejects an unmapped answer on an IDF-DAR question', () => {
  const unmapped = structuredClone(questions);
  const nephropathy = unmapped.questions.find((question) => question.id === 'nephropathy')!;
  nephropathy.answers.push({ id: 'other', templateId: 'questions.nephropathy.other' } as never);
  expect(loadQuestions(unmapped).success).toBe(false);
});

test('"none" is the only exclusive answer of the red-flag question', () => {
  const flags = questions.questions.find((question) => question.id === 'red-flags')!;
  expect(flags.answers.filter((answer) => 'exclusive' in answer).map((answer) => answer.id)).toEqual(['none']);
});

test('every question and answer template exists in English and Arabic', () => {
  const ids = [
    ...questions.questions.map((question) => question.templateId),
    ...questions.questions.flatMap((question) => question.answers.map((answer) => answer.templateId)),
  ];
  expect(new Set(ids).size).toBe(ids.length);
  for (const id of ids) {
    expect(renderTemplate(id, {}, 'en').length, id).toBeGreaterThan(0);
    expect(renderTemplate(id, {}, 'ar').length, id).toBeGreaterThan(0);
  }
});
