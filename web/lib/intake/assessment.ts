import 'server-only';

import demoMedicines from '../../generated/seed/fake-abu-khalid-medicines.json';
import demoRisk from '../../generated/seed/fake-risk-answers.json';
import { parseMedicineId } from '../contracts';
import type { Medicine } from '../contracts/model';
import { findDrug, draftPlan } from '../engine/plan';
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
  const medicines: Medicine[] = scan.selections.map((selection) => {
    const drug = findDrug(selection.productId);
    return {
      id: parseMedicineId(selection.id),
      productId: selection.productId,
      activeIngredient: drug?.activeIngredient.value ?? missing('Ingredient not confirmed'),
      form: drug?.form.value ?? missing('Form not confirmed'),
      strength: missing('Strength not confirmed'),
      frequency: missing('Frequency not confirmed'),
      photo: missing('Box photo persistence belongs to U11'),
      matchConfidence: missing('Match not confirmed'),
      tagId: missing('No tag bound'),
    };
  });
  // U11 supplies durable confirmation records. Screen 2 records patient
  // selections only, so the engine leaves each provisional medicine unscheduled.
  return draftPlan({ fake }, medicines, window, { confirmations: [], risk, fastAnyway });
}
