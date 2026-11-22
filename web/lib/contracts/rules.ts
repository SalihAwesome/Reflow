import type { z } from 'zod';
import bundle from '../../generated/rules.json';
import { matchesFrequency, ruleBookSchema } from './rule-schema.mjs';

// U13: the rules in rules/*.yaml, compiled by the build into generated/rules.json.
export type RuleBook = z.infer<typeof ruleBookSchema>;
export type DrugRule = RuleBook['rules'][number];
export type Interaction = RuleBook['interactions'][number];

export const loadRuleBook = (input: unknown = bundle) => ruleBookSchema.safeParse(input);

function requireRuleBook(result: ReturnType<typeof loadRuleBook>): RuleBook {
  if (result.success) return result.data;
  throw new Error('rules.json: invalid rules', { cause: result.error });
}

export const ruleBook = requireRuleBook(loadRuleBook());

// An ATC code can have different rules at disjoint frequencies.
export const rulesForAtc = (atcCode: string, book: RuleBook = ruleBook): readonly DrugRule[] =>
  book.rules.filter((rule) => rule.atcPrefixes.some((prefix) => atcCode.startsWith(prefix)));

export const rulesForMedicine = (atcCode: string, timesPerDay: number | undefined, book: RuleBook = ruleBook) =>
  rulesForAtc(atcCode, book).filter((rule) => matchesFrequency(rule.frequency, timesPerDay));
