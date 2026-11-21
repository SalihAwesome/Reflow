import type { z } from 'zod';
import bundle from '../../generated/rules.json';
import { ruleBookSchema } from './rule-schema.mjs';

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

// The rules whose ATC prefix matches a full ATC code. The schema allows at most one.
export const rulesForAtc = (atcCode: string, book: RuleBook = ruleBook): readonly DrugRule[] =>
  book.rules.filter((rule) => rule.atcPrefixes.some((prefix) => atcCode.startsWith(prefix)));
