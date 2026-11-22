import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { loadRuleBook, parseRuleFile } from '../scripts/compile-reflow-data.mjs';
import { ruleBookSchema, ruleLabels, ruleSchema, ruleSlots } from '../lib/contracts/rule-schema.mjs';
import { ruleBook, rulesForAtc } from '../lib/contracts/rules';
import { drugCatalog } from '../lib/contracts/drugs';
import { topics } from '../lib/contracts';

// U13's check. Every rule is a clinical draft copied from the brief's Step 3 table.
const rulesDir = fileURLToPath(new URL('../../rules/', import.meta.url));
const briefPath = fileURLToPath(new URL('../../docs/project-brief.md', import.meta.url));

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type RawRule = Record<string, Json>;

const loaded = await loadRuleBook(rulesDir);
const rawRules = () => structuredClone(loaded.rules) as unknown as RawRule[];
const brief = await readFile(briefPath, 'utf8');

// The plan's field list for a rule, in docs/software-plan.md, U13.
const requiredFields = [
  'id', 'version', 'drugClass', 'atcPrefixes', 'slots', 'minGapHours', 'food', 'labels',
  'warnings', 'escalate', 'templateIds', 'source', 'status', 'reviewer',
];

describe('every rule file loads and fails on a missing field, a missing source, or an unknown label', () => {
  test('loads the five demo classes as clinical drafts with no reviewer and a reason', () => {
    const demoCodes = drugCatalog.drugs.filter((drug) => drug.demo).map((drug) => drug.atc.code);
    const demoRules = loaded.rules.filter((rule) => rule.atcPrefixes.some((prefix) =>
      demoCodes.some((code) => code.startsWith(prefix))));
    expect(demoRules.map((rule) => rule.id).sort())
      .toEqual(['basal-insulin', 'beta-blocker', 'levodopa', 'metformin', 'sulfonylurea']);
    for (const rule of loaded.rules) {
      expect(rule.status).toBe('clinical-draft');
      expect(rule.reviewer).toBeNull();
      expect(rule.reason).toMatch(/\S/);
      expect(rule.source).toMatch(/^docs\/project-brief\.md, /);
      expect(brief).toContain(rule.briefRow);
    }
    expect(ruleBook.rules).toEqual(loaded.rules);
  });

  test.each(requiredFields)('rejects every rule without %s', (field) => {
    for (const rule of rawRules()) {
      delete rule[field];
      expect(ruleSchema.safeParse(rule).success, rule.id + ' without ' + field).toBe(false);
    }
  });

  test('rejects a clinical draft with no reason, or with a reviewer', () => {
    for (const rule of rawRules()) {
      expect(ruleSchema.safeParse(rule).success).toBe(true);
      expect(ruleSchema.safeParse({ ...rule, reason: undefined }).success).toBe(false);
      expect(ruleSchema.safeParse({ ...rule, reviewer: 'Someone' }).success).toBe(false);
    }
  });

  test('rejects an empty or blank source', () => {
    for (const rule of rawRules()) {
      expect(ruleSchema.safeParse({ ...rule, source: '' }).success).toBe(false);
      expect(ruleSchema.safeParse({ ...rule, source: '   ' }).success).toBe(false);
      expect(ruleSchema.safeParse({ ...rule, source: null }).success).toBe(false);
    }
  });

  test('rejects an unknown label', () => {
    for (const rule of rawRules()) {
      expect(ruleSchema.safeParse({ ...rule, labels: ['maybe'] }).success).toBe(false);
      expect(ruleSchema.safeParse({ ...rule, labels: ['Move'] }).success).toBe(false);
      expect(ruleSchema.safeParse({ ...rule, labels: [] }).success).toBe(false);
    }
  });

  test('knows the same labels and slots as shared/labels.json and shared/slots.json', () => {
    expect(ruleLabels).toEqual(topics.labels.ids);
    expect(ruleSlots).toEqual(topics.slots.ids);
  });

  test('rejects a YAML file whose name differs from its id', () => {
    const yaml = 'id: other\n';
    expect(() => parseRuleFile(yaml, 'metformin.yaml')).toThrow(/metformin\.yaml/);
  });
});

// Each number a rule may hold, with the words of the brief's Step 3 table that give it.
// timesPerDay -> slot -> prescribed doses in that slot.
const expectedPatterns: Record<string, { brief: string; patterns: Record<number, Record<string, number>> }> = {
  metformin: {
    brief: 'Once daily at iftar; twice daily at iftar and suhoor; three times daily: '
      + 'two doses\' worth at iftar, one at suhoor',
    patterns: { 1: { iftar: 1 }, 2: { iftar: 1, suhoor: 1 }, 3: { iftar: 2, suhoor: 1 } },
  },
  sulfonylurea: {
    brief: 'Main dose at iftar; a suhoor dose may need reducing',
    patterns: { 1: { iftar: 1 }, 2: { iftar: 1, suhoor: 1 } },
  },
  'basal-insulin': { brief: 'Dose taken at iftar, often reduced', patterns: { 1: { iftar: 1 } } },
  'beta-blocker': { brief: 'At iftar or late night', patterns: { 1: { iftar: 1 } } },
  levodopa: {
    brief: 'Doses compressed into the night window; long-acting options considered; band monitoring advised',
    patterns: {},
  },
  'premixed-insulin': { brief: 'Re-planned around iftar and suhoor meals', patterns: {} },
  'bolus-insulin': { brief: 'Re-planned around iftar and suhoor meals', patterns: {} },
  'sglt2-inhibitor': { brief: 'At iftar; hydration warning', patterns: { 1: { iftar: 1 } } },
  'dpp4-inhibitor': { brief: 'Once daily, no dose change', patterns: {} },
  diuretic: {
    brief: 'At iftar, never at suhoor (avoids dehydration during the day)', patterns: { 1: { iftar: 1 } },
  },
  'once-daily-blood-pressure': { brief: 'At iftar or late night', patterns: { 1: { iftar: 1 } } },
  statin: { brief: 'At iftar or late night', patterns: { 1: { iftar: 1 } } },
  levothyroxine: {
    brief: 'One fixed slot on an empty stomach (before suhoor, or late night after iftar)',
    patterns: { 1: { suhoor: 1 } },
  },
  'proton-pump-inhibitor': { brief: 'Before suhoor', patterns: { 1: { suhoor: 1 } } },
  'antiepileptic-twice-daily': {
    brief: 'At iftar and suhoor, about 12 h apart where possible', patterns: { 2: { iftar: 1, suhoor: 1 } },
  },
  'antiepileptic-frequent': { brief: 'Possible switch to an extended-release form; never stop suddenly', patterns: {} },
  paracetamol: { brief: 'Spread across the night window with minimum gaps', patterns: {} },
  nsaid: { brief: 'Spread across the night window with minimum gaps', patterns: {} },
  warfarin: { brief: 'One fixed time each day, INR check advised', patterns: {} },
};

const numericLeaves = (value: Json, path: string[] = []): string[] => {
  if (typeof value === 'number') return [path.join('.')];
  if (value === null || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([key, child]) => numericLeaves(child, [...path, key]));
};

describe('no rule holds a dose number the brief does not give', () => {
  test('holds numbers only in versions, frequency selectors, and prescribed-dose patterns', () => {
    const allowed = /^(?:version|frequency\.(?:min|max)|slots\.\d+\.timesPerDay|slots\.\d+\.doses\.\d+\.prescribedDoses)$/;
    for (const rule of rawRules()) {
      const stray = numericLeaves(rule).filter((path) => !allowed.test(path));
      expect(stray, String(rule.id)).toEqual([]);
    }
  });

  test('holds exactly the slot patterns the brief\'s words give, quoted from the brief', () => {
    for (const rule of loaded.rules) {
      const expected = expectedPatterns[rule.id];
      expect(expected, rule.id).toBeDefined();
      expect(brief).toContain(expected.brief);
      const patterns = Object.fromEntries(rule.slots.map((pattern) => [
        pattern.timesPerDay,
        Object.fromEntries(pattern.doses.map((entry) => [entry.slot, entry.prescribedDoses])),
      ]));
      expect(patterns, rule.id).toEqual(expected.patterns);
      for (const pattern of rule.slots) expect(expected.brief).toContain(pattern.briefText);
    }
  });

  test('quotes the brief exactly in every warning and escalation', () => {
    for (const rule of loaded.rules) {
      for (const entry of [...rule.warnings, ...rule.escalate, ...rule.slots]) {
        expect(brief, rule.id).toContain(entry.briefText);
      }
    }
  });

  test('leaves unsourced gaps and food rules null with a reason', () => {
    for (const rule of loaded.rules) {
      expect(rule.minGapHours, rule.id).toMatchObject({ value: null, reason: expect.stringMatching(/\S/) });
      if (rule.id === 'levothyroxine') expect(rule.food).toBe('empty-stomach');
      else expect(rule.food, rule.id).toMatchObject({ value: null, reason: expect.stringMatching(/\S/) });
    }
  });

  test('rejects a dose amount, a reduction, or a pattern that changes the number of doses', () => {
    const metformin = rawRules().find((rule) => rule.id === 'metformin') as RawRule;
    const withDose = (change: (dose: Record<string, Json>) => void) => {
      const rule = structuredClone(metformin);
      change(((rule.slots as Json[])[0] as { doses: Record<string, Json>[] }).doses[0]);
      return ruleSchema.safeParse(rule).success;
    };
    expect(withDose(() => {})).toBe(true);
    expect(withDose((dose) => { dose.amount = 500; })).toBe(false);
    expect(withDose((dose) => { dose.reduceByPercent = 20; })).toBe(false);
    expect(withDose((dose) => { dose.prescribedDoses = 2; })).toBe(false);
    expect(withDose((dose) => { dose.prescribedDoses = 0.5; })).toBe(false);
    expect(ruleSchema.safeParse({ ...metformin, doseReduction: 0.2 }).success).toBe(false);
  });
});

describe('the labels and flags the brief gives', () => {
  const byId = Object.fromEntries(loaded.rules.map((rule) => [rule.id, rule]));

  test('gives each class the brief\'s label, and basal insulin Adjust + Prescriber', () => {
    expect(byId.metformin.labels).toEqual(['move']);
    expect(byId.sulfonylurea.labels).toEqual(['adjust']);
    expect(byId['basal-insulin'].labels).toEqual(['adjust', 'prescriber']);
    expect(byId['beta-blocker'].labels).toEqual(['move']);
    expect(byId.levodopa.labels).toEqual(['prescriber']);
  });

  test('offers bisoprolol late night as the alternative to iftar', () => {
    expect(byId['beta-blocker'].slots).toEqual([{
      timesPerDay: 1,
      doses: [{ slot: 'iftar', alternatives: ['night'], prescribedDoses: 1 }],
      briefText: 'At iftar or late night',
    }]);
  });

  test('flags glibenclamide, WHO ATC A10BB01, as higher risk', () => {
    const flag = byId.sulfonylurea.warnings.find((entry) => entry.id === 'glibenclamide-higher-risk');
    expect(flag).toMatchObject({
      when: { atcCodes: ['A10BB01'] },
      audience: 'pharmacist',
      briefText: 'Glibenclamide flagged as higher risk',
    });
  });

  test('gives levodopa no slot and sends it to the prescriber', () => {
    expect(byId.levodopa.slots).toEqual([]);
    expect(byId.levodopa.escalate.map((entry) => entry.to)).toEqual(['prescriber']);
  });
});

describe('ATC prefixes', () => {
  test('claims each demo drug with exactly one rule', () => {
    const claims = Object.fromEntries(drugCatalog.drugs.filter((drug) => drug.demo)
      .map((drug) => [drug.id, rulesForAtc(drug.atc.code).map((rule) => rule.id)]));
    expect(claims).toEqual({
      'insulin-glargine': ['basal-insulin'],
      'gliclazide-mr': ['sulfonylurea'],
      metformin: ['metformin'],
      bisoprolol: ['beta-blocker'],
      levodopa: ['levodopa'],
    });
  });

  test('rejects two rules that claim the same ATC code', () => {
    const rules = rawRules();
    const metformin = rules.find((rule) => rule.id === 'metformin') as RawRule;
    metformin.atcPrefixes = ['A10B'];
    expect(ruleBookSchema.safeParse({ rules, interactions: [] }).success).toBe(false);
  });

  test('allows a shared ATC code only with disjoint frequency selectors', () => {
    const twice = loaded.rules.find((rule) => rule.id === 'antiepileptic-twice-daily');
    const frequent = loaded.rules.find((rule) => rule.id === 'antiepileptic-frequent');
    expect(twice?.frequency).toEqual({ min: 2, max: 2 });
    expect(frequent?.frequency).toEqual({ min: 3 });
    expect(ruleBookSchema.safeParse({ rules: [twice, frequent], interactions: [] }).success).toBe(true);
    expect(ruleBookSchema.safeParse({
      rules: [twice, { ...frequent, frequency: { min: 2 } }], interactions: [],
    }).success).toBe(false);
  });

  test('rejects two prefixes of one rule that overlap', () => {
    const sulfonylurea = rawRules().find((rule) => rule.id === 'sulfonylurea') as RawRule;
    expect(ruleSchema.safeParse({ ...sulfonylurea, atcPrefixes: ['A10BB', 'A10BB01'] }).success).toBe(false);
  });

  test('rejects a slot warning on a slot the rule never uses', () => {
    const sulfonylurea = rawRules().find((rule) => rule.id === 'sulfonylurea') as RawRule;
    const warnings = sulfonylurea.warnings as Record<string, Json>[];
    warnings.forEach((entry) => {
      if (entry.id === 'suhoor-dose-review') entry.when = { slot: 'night' };
    });
    expect(ruleSchema.safeParse(sulfonylurea).success).toBe(false);
  });

  test('rejects a glibenclamide flag outside the rule\'s prefixes', () => {
    const sulfonylurea = rawRules().find((rule) => rule.id === 'sulfonylurea') as RawRule;
    const warnings = sulfonylurea.warnings as Record<string, Json>[];
    warnings.forEach((entry) => {
      if (entry.id === 'glibenclamide-higher-risk') entry.when = { atcCodes: ['C07AB07'] };
    });
    expect(ruleSchema.safeParse(sulfonylurea).success).toBe(false);
  });
});

test('loads rules/interactions.yaml, where every pair needs a source', () => {
  expect(loaded.interactions).toEqual([]);
  expect(ruleBook.interactions).toEqual([]);
  const pair = {
    id: 'example', first: ['A10BA02'], second: ['C07AB07'], minGapHours: 2,
    status: 'clinical-draft', reviewer: null, reason: 'Fixture.',
  };
  expect(ruleBookSchema.safeParse({ rules: [], interactions: [pair] }).success).toBe(false);
  expect(ruleBookSchema.safeParse({ rules: [], interactions: [{ ...pair, source: 'Fixture' }] }).success)
    .toBe(true);
  const signed = { ...pair, source: 'Fixture', reviewer: 'Someone' };
  expect(ruleBookSchema.safeParse({ rules: [], interactions: [signed] }).success).toBe(false);
});
