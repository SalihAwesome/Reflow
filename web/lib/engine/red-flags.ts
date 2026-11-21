import { z } from 'zod';
import questionsJson from '../../generated/shared/clinical/questions.json';
import type { Medicine, Patient } from '../contracts/model';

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
});
const questionsSchema = z.strictObject({
  status: z.literal('clinical-draft'),
  source: nonempty,
  reviewer: z.null(),
  reason: nonempty,
  derivedElements: z.array(z.strictObject({ element: nonempty, from: nonempty })),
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
