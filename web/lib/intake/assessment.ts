import 'server-only';

import demoMedicines from '../../generated/seed/fake-abu-khalid-medicines.json';
import demoRisk from '../../generated/seed/fake-risk-answers.json';
import { parseUtcTime } from '../contracts';
import type { Confirmation, Medicine } from '../contracts/model';
import { ruleBook } from '../contracts/rules';
import { draftPlan } from '../engine/plan';
import { fromQuestionAnswers, healthQuestions, redFlags, type PickedAnswers } from '../engine/red-flags';
import { answerForValue, riskScore } from '../engine/risk';
import type { FastingWindow } from '../engine';
import type { ScanIntake } from './model';

export function assessmentFor(answers: PickedAnswers, scan: ScanIntake, window: FastingWindow | null, fake: boolean) {
  const { conditions, riskAnswers } = fromQuestionAnswers(answers);
  if (healthQuestions.questions.some(({ id }) => {
    const answer = answers[id];
    return typeof answer !== 'string' && (!answer || answer.length === 0);
  })) throw new Error('The questionnaire is incomplete.');

  // D23 applies only to the seeded demo selection. Generic insulin on a box
  // does not establish its concentration, and a scan cannot establish a regimen.
  const pickedIds = new Set(scan.selections.map(({ productId }) => productId));
  const demoTreatment = fake && demoMedicines.fake && demoRisk.fake
    && pickedIds.size === scan.selections.length && pickedIds.size === demoMedicines.medicines.length
    && demoMedicines.medicines.every(({ productId }) => pickedIds.has(productId));
  const risk = riskScore({
    ...riskAnswers,
    treatment: demoTreatment ? demoRisk.answers.treatment : null,
    'fasting-hours': window ? answerForValue('fasting-hours', window.fastingMinutes / 60, 'hours') : null,
  });
  return { risk, conditions, flags: redFlags({ conditions }, []) };
}

function missing(reason: string) {
  return { value: null, reason };
}

export function caseDraft(scan: ScanIntake, window: FastingWindow, risk: ReturnType<typeof assessmentFor>['risk'],
  fake: boolean, fastAnyway: boolean) {
  const confirmations: Confirmation[] = [];
  const incomplete = new Map<string, 'no-frequency' | 'not-confirmed'>();
  const medicines: Medicine[] = scan.selections.map((selection) => {
    const { id, productId, confirmation, medicine } = selection;
    const frequency = medicine?.times_per_day && medicine.frequency_source
      ? { timesPerDay: medicine.times_per_day, source: medicine.frequency_source }
      : missing(medicine?.missing_reasons.frequency ?? 'Frequency not confirmed');
    if (confirmation && confirmation.productId === productId) {
      confirmations.push({
        kind: 'confirmed', medicineId: id, productId: confirmation.productId,
        confirmedAt: parseUtcTime(new Date(confirmation.confirmedAt).toISOString()),
      });
      if (!('timesPerDay' in frequency)) incomplete.set(id, 'no-frequency');
      else if (!medicine?.strength && !selection.strengthEntered) incomplete.set(id, 'not-confirmed');
    }
    return {
      id,
      productId: productId ?? missing(medicine?.missing_reasons.product_id ?? 'Identity not confirmed'),
      activeIngredient: medicine?.active_ingredient ?? missing(medicine?.missing_reasons.active_ingredient ?? 'Ingredient not confirmed'),
      form: medicine?.form ?? missing(medicine?.missing_reasons.form ?? 'Form not confirmed'),
      strength: medicine?.strength ?? missing(medicine?.missing_reasons.strength ?? 'Strength not confirmed'),
      frequency,
      photo: medicine?.photo_path ?? missing(medicine?.missing_reasons.photo ?? 'Box photo unavailable'),
      matchConfidence: medicine?.match_confidence ?? missing(medicine?.missing_reasons.match_confidence ?? 'Match not confirmed'),
      tagId: missing('No tag bound'),
    };
  });
  const draft = draftPlan({ fake }, medicines, window, { confirmations, risk, fastAnyway });
  const lines = draft.lines.filter((line) => !incomplete.has(line.medicineId));
  for (const medicine of medicines) {
    const reason = incomplete.get(medicine.id);
    if (reason) lines.push({ kind: 'unscheduled', medicineId: medicine.id, slot: null, dose: null, labels: null, reason });
  }
  const ruleIds = new Set(lines.flatMap((line) => 'rule' in line ? [line.rule.ruleId] : []));
  return {
    ...draft, lines,
    rules: ruleBook.rules.filter(({ id }) => ruleIds.has(id)),
  };
}
