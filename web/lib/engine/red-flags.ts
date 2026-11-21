import { z } from 'zod';
import questionsJson from '../../generated/shared/clinical/questions.json';
import type { Medicine, Patient } from '../contracts/model';
import type { RiskAnswers } from './risk';

// The health questions and the red-flag checklist from the brief (CLINICAL DRAFT).
// A red flag is a condition id that the patient picked in a health question.

const nonempty = z.string().trim().min(1);
const answerBase = {
  id: nonempty, templateId: nonempty, condition: nonempty.optional(),
  // An exclusive answer, such as "None of these", cannot be picked with another.
  exclusive: z.literal(true).optional(),
};
const answer = z.union([
  z.strictObject({ ...answerBase, idfDarAnswer: nonempty.optional() }),
  z.strictObject({ ...answerBase, idfDarAnswer: z.null(), reason: nonempty }),
]);
const question = z.strictObject({
  id: nonempty,
  templateId: nonempty,
  select: z.enum(['one', 'many']),
  idfDarElement: nonempty.nullable(),
  answers: z.array(answer).min(2),
}).refine(
  // riskScore takes one answer for every element but treatment, which is not asked.
  ({ select, idfDarElement }) => select === 'one' || idfDarElement === null,
  'A question that maps to an IDF-DAR element takes one answer.',
).refine(
  // On an IDF-DAR question, every answer maps to an IDF-DAR answer, or to null with a reason.
  ({ idfDarElement, answers }) => idfDarElement === null
    || answers.every((option) => option.idfDarAnswer !== undefined),
  'Every answer of an IDF-DAR question needs idfDarAnswer.',
);
const redFlag = z.strictObject({
  id: nonempty,
  text: nonempty,
  status: z.literal('clinical-draft'),
  source: nonempty,
  reviewer: z.null(),
  reason: nonempty,
  note: nonempty.optional(),
});
const questionsSchema = z.strictObject({
  status: z.literal('clinical-draft'),
  source: nonempty,
  reviewer: z.null(),
  reason: nonempty,
  derivedElements: z.array(z.strictObject({ element: nonempty, from: nonempty })),
  answeredMarker: z.strictObject({ prefix: nonempty, reason: nonempty }),
  questions: z.array(question).min(1),
  redFlags: z.array(redFlag).min(1),
}).refine(
  ({ questions, redFlags }) => {
    const flags = new Set(redFlags.map((flag) => flag.id));
    return questions.every((entry) => entry.answers.every(
      (option) => option.condition === undefined || flags.has(option.condition),
    ));
  },
  'Every answer condition must be a listed red flag.',
);

export type HealthQuestions = z.infer<typeof questionsSchema>;
export const loadQuestions = (input: unknown) => questionsSchema.safeParse(input);

function requireQuestions(): HealthQuestions {
  const result = loadQuestions(questionsJson);
  if (result.success) return result.data;
  throw new Error('questions.json: invalid', { cause: result.error });
}

export const healthQuestions = requireQuestions();
export type RedFlagId = string;
export type RedFlagService = (
  patient: Pick<Patient, 'conditions'>,
  medicines: readonly Medicine[],
) => readonly RedFlagId[];

// Reads the red flags from the patient's answers only. Nothing is inferred from a
// medicine's frequency or a lab band, so the medicines are not read yet. The
// antibiotic flag can read them once U08 gives ATC codes.
export const redFlags: RedFlagService = (patient) => {
  const conditions = new Set(patient.conditions);
  return healthQuestions.redFlags.map((flag) => flag.id).filter((id) => conditions.has(id));
};

// The questions with an answer that sets a red flag, such as pregnancy and the
// red-flag checklist.
const flagQuestions = healthQuestions.questions
  .filter((entry) => entry.answers.some((option) => option.condition !== undefined))
  .map((entry) => entry.id);
const answeredMarker = (questionId: string) => healthQuestions.answeredMarker.prefix + questionId;

// An empty list of red flags means "none" only when the patient answered every
// question that can set one. Otherwise an answer is missing, and the pharmacist decides.
export const redFlagsAnswered = (patient: Pick<Patient, 'conditions'>) =>
  flagQuestions.every((id) => patient.conditions.includes(answeredMarker(id)));

// Question id to the picked answer id, or a list for a "many" question.
// null and an empty list mean the question is not answered.
export type PickedAnswers = Readonly<Partial<Record<string, string | readonly string[] | null>>>;

// Turns the picked answers into IDF-DAR answers and the patient's conditions. This
// is the one path from the health questions to riskScore and redFlags. Treatment
// and fasting hours are not asked; the caller adds them (see derivedElements).
export function fromQuestionAnswers(picked: PickedAnswers): {
  riskAnswers: RiskAnswers; conditions: readonly string[];
} {
  const byId = new Map(healthQuestions.questions.map((entry) => [entry.id, entry]));
  const riskAnswers: Record<string, string | null> = {};
  const conditions: string[] = [];
  for (const [questionId, value] of Object.entries(picked)) {
    const entry = byId.get(questionId);
    if (!entry) throw new Error('Unknown health question ' + questionId);
    if (value === undefined || value === null) continue;
    if (entry.select === 'one' && typeof value !== 'string') {
      throw new Error('Health question ' + questionId + ' takes one answer.');
    }
    const ids = typeof value === 'string' ? [value] : value;
    if (ids.length === 0) continue;
    if (new Set(ids).size !== ids.length) throw new Error('Repeated answer for health question ' + questionId);
    const options = ids.map((id) => {
      const option = entry.answers.find((answer) => answer.id === id);
      if (!option) throw new Error('Unknown answer ' + id + ' for health question ' + questionId);
      return option;
    });
    if (options.length > 1 && options.some((option) => option.exclusive)) {
      throw new Error('An exclusive answer of health question ' + questionId + ' was picked with another.');
    }
    if (entry.idfDarElement !== null) {
      const [option] = options;
      riskAnswers[entry.idfDarElement] = option.idfDarAnswer ?? null;
    }
    for (const option of options) if (option.condition) conditions.push(option.condition);
    if (flagQuestions.includes(questionId)) conditions.push(answeredMarker(questionId));
  }
  return { riskAnswers, conditions };
}
