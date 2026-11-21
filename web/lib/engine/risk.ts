import { z } from 'zod';
import idfDarJson from '../../generated/shared/clinical/idf-dar.json';

// IDF-DAR 2026 risk score. The points come from shared/clinical/idf-dar.json, which
// a test compares with docs/verified-facts.md. This file holds no clinical number.

const nonempty = z.string().trim().min(1);
// Every point in the 2026 table is a multiple of 0.25, so sums run on whole quarters.
const points = z.number().refine((value) => Number.isInteger(value * 4), 'Points must be multiples of 0.25.');
const range = z.strictObject({
  min: z.number().optional(),
  minInclusive: z.boolean().optional(),
  max: z.number().optional(),
  maxInclusive: z.boolean().optional(),
}).refine(
  ({ min, minInclusive, max, maxInclusive }) =>
    (min === undefined) === (minInclusive === undefined)
    && (max === undefined) === (maxInclusive === undefined)
    && (min !== undefined || max !== undefined),
  'A range needs an edge, and each edge needs its inclusive flag.',
);
const citedAnswer = z.strictObject({
  id: nonempty, text: nonempty, points, page: z.int().positive(), range: range.optional(),
});
const defaultAnswer = z.strictObject({
  id: nonempty, text: nonempty, points, status: z.literal('default'), reason: nonempty,
});
const element = z.strictObject({
  id: nonempty,
  number: nonempty,
  name: nonempty,
  select: z.enum(['one', 'many']),
  figure: nonempty,
  page: z.int().positive(),
  // The unit printed in Fig. 1 for an element whose answers are ranges.
  unit: nonempty.optional(),
  answers: z.array(z.union([citedAnswer, defaultAnswer])).min(1),
}).refine(
  ({ answers }) => new Set(answers.map((answer) => answer.id)).size === answers.length,
  'Answer ids must be unique.',
).refine(
  ({ answers }) => new Set(answers.map((answer) => answer.text)).size === answers.length,
  'Answer texts must be unique.',
).refine(
  ({ unit, answers }) => (unit !== undefined) === answers.some((answer) => 'range' in answer),
  'An element has a unit exactly when its answers have ranges.',
);
const categoryId = z.enum(['low', 'moderate', 'high']);
const cited = { figure: nonempty, page: z.int().positive() };
const idfDarSchema = z.strictObject({
  calculator: nonempty,
  version: z.literal('2026'),
  status: z.literal('verified'),
  source: nonempty,
  scoring: z.strictObject({ rule: z.literal('sum'), text: nonempty, ...cited }),
  rangeNote: nonempty,
  elements: z.array(element).min(1).refine(
    (elements) => new Set(elements.map((entry) => entry.id)).size === elements.length,
    'Element ids must be unique.',
  ),
  categories: z.tuple([
    z.strictObject({ id: z.literal('low'), min: z.number(), max: z.number(), ...cited }),
    z.strictObject({ id: z.literal('moderate'), min: z.number(), max: z.number(), ...cited }),
    z.strictObject({ id: z.literal('high'), above: z.number(), ...cited }),
  ]).refine(
    ([low, moderate, high]) => low.min <= low.max && low.max < moderate.min
      && moderate.min <= moderate.max && moderate.max === high.above,
    'The categories must run in order, and moderate must end where high starts.',
  ),
  edgeCases: z.strictObject({
    id: z.literal('D22'),
    status: z.literal('default'),
    value: z.strictObject({
      sharedBandEdge: z.literal('more-points'),
      betweenLowAndModerate: categoryId,
      belowZero: categoryId,
    }),
    reason: nonempty,
  }),
});

export type IdfDar = z.infer<typeof idfDarSchema>;
export const loadIdfDar = (input: unknown) => idfDarSchema.safeParse(input);

function requireIdfDar(): IdfDar {
  const result = loadIdfDar(idfDarJson);
  if (result.success) return result.data;
  throw new Error('idf-dar.json: invalid', { cause: result.error });
}

export const idfDar = requireIdfDar();
const elements = new Map(idfDar.elements.map((entry) => [entry.id, entry]));

// Keys are element ids, values are answer ids. A "many" element takes a list.
// null, undefined, and an empty list all mean the element is not answered.
export type RiskAnswers = Readonly<Partial<Record<string, string | readonly string[] | null>>>;
export type RiskFactor = { id: string; points: number; answers: readonly string[] };
export type RiskCategory = 'low' | 'moderate' | 'high';
export type RiskScore =
  | { category: RiskCategory; score: number; factors: readonly RiskFactor[] }
  | {
      category: 'incomplete'; score: null; reason: string;
      factors: readonly RiskFactor[]; missing: readonly string[];
    };

export function categorize(score: number): RiskCategory {
  const [low, moderate, high] = idfDar.categories;
  const { betweenLowAndModerate, belowZero } = idfDar.edgeCases.value;
  if (score > high.above) return 'high';
  if (score >= moderate.min && score <= moderate.max) return 'moderate';
  if (score >= low.min && score <= low.max) return 'low';
  if (score < low.min) return belowZero;
  if (score > low.max && score < moderate.min) return betweenLowAndModerate;
  throw new Error('Score ' + score + ' falls in no IDF-DAR category.');
}

function answerIds(elementId: string, value: string | readonly string[]): readonly string[] {
  const entry = elements.get(elementId)!;
  const ids = typeof value === 'string' ? [value] : value;
  if (entry.select === 'one' && typeof value !== 'string') {
    throw new Error('IDF-DAR element ' + elementId + ' takes one answer.');
  }
  if (new Set(ids).size !== ids.length) throw new Error('Repeated answer for IDF-DAR element ' + elementId);
  for (const id of ids) {
    if (!entry.answers.some((answer) => answer.id === id)) {
      throw new Error('Unknown answer ' + id + ' for IDF-DAR element ' + elementId);
    }
  }
  return ids;
}

// A missing element gives "incomplete" with no total and no category, so a partial
// total never reads as low. U15 gives an incomplete score the same plan line as a
// high one. An unknown element or answer id is a bug in the caller, so it throws.
export function riskScore(answers: RiskAnswers): RiskScore {
  for (const id of Object.keys(answers)) {
    if (!elements.has(id)) throw new Error('Unknown IDF-DAR element ' + id);
  }

  const factors: RiskFactor[] = [];
  const missing: string[] = [];
  for (const entry of idfDar.elements) {
    const value = answers[entry.id];
    const ids = value === undefined || value === null ? [] : answerIds(entry.id, value);
    if (ids.length === 0) {
      missing.push(entry.id);
      continue;
    }
    const quarters = ids.reduce(
      (sum, id) => sum + entry.answers.find((answer) => answer.id === id)!.points * 4,
      0,
    );
    factors.push({ id: entry.id, points: quarters / 4, answers: ids });
  }

  if (missing.length > 0) {
    return {
      category: 'incomplete',
      score: null,
      reason: 'Unanswered IDF-DAR elements: ' + missing.join(', ') + '. The pharmacist completes them.',
      factors,
      missing,
    };
  }
  const score = factors.reduce((sum, factor) => sum + factor.points * 4, 0) / 4;
  return { category: categorize(score), score, factors };
}

// Maps a measured value, such as an eGFR of 45, to its answer. A value that two
// printed ranges include takes the one with more points, by D22.
export function answerForValue(elementId: string, value: number, unit: string): string {
  const entry = elements.get(elementId);
  if (!entry) throw new Error('Unknown IDF-DAR element ' + elementId);
  if (entry.unit !== unit) {
    throw new Error('IDF-DAR element ' + elementId + ' takes ' + (entry.unit ?? 'no measured value'));
  }
  if (!Number.isFinite(value) || value < 0) {
    throw new Error('Not a measured value for IDF-DAR element ' + elementId + ': ' + value);
  }
  const ranged = entry.answers.flatMap((answer) => ('range' in answer && answer.range ? [answer] : []));
  if (ranged.length === 0) throw new Error('IDF-DAR element ' + elementId + ' takes no measured value.');

  const matches = ranged.filter(({ range }) => {
    const { min, minInclusive, max, maxInclusive } = range!;
    const aboveMin = min === undefined || (minInclusive ? value >= min : value > min);
    const belowMax = max === undefined || (maxInclusive ? value <= max : value < max);
    return aboveMin && belowMax;
  });
  if (matches.length === 0) throw new Error('No IDF-DAR range holds ' + value + ' for ' + elementId);
  return matches.reduce((best, answer) => (answer.points > best.points ? answer : best)).id;
}

