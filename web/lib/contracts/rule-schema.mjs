import { z } from 'zod';

// U13: the schema for one rule file in rules/ and for rules/interactions.yaml.
// The build script and the engine's loader both parse with these, so one schema decides.
// A rule holds timing only. It has no field for a dose amount, a reduction, or a percentage:
// where the brief gives no number, the line becomes Adjust or Prescriber and the pharmacist sets it.

const nonempty = z.string().trim().min(1);

export const ruleLabels = ['move', 'adjust', 'prescriber', 'not-advised'];
export const ruleSlots = ['suhoor', 'iftar', 'night'];

const label = z.enum(ruleLabels);
const slot = z.enum(ruleSlots);
const atcCode = z.string().regex(/^[A-Z]\d{2}[A-Z]{2}\d{2}$/);
const atcPrefix = z.string().regex(/^[A-Z](?:\d{2}(?:[A-Z](?:[A-Z](?:\d{2})?)?)?)?$/);
const templateId = z.string().regex(/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/);
const missing = z.strictObject({ value: z.null(), reason: nonempty });

// The brief's own words, copied exactly. The tests find each one in docs/project-brief.md.
const briefText = nonempty;

const dose = z.strictObject({
  slot,
  // Other slots the pharmacist may pick instead. The draft uses `slot`.
  alternatives: z.array(slot).min(1).optional(),
  beforeMeal: missing.optional(),
  // How many of the patient's prescribed doses this slot takes, as in
  // "two doses' worth at iftar". A count of doses, never an amount.
  prescribedDoses: z.int().positive(),
}).refine((entry) => entry.beforeMeal === undefined || entry.slot === 'suhoor',
  'A before-meal offset uses the suhoor slot.');

const slotPattern = z.strictObject({
  timesPerDay: z.int().positive(),
  doses: z.array(dose).min(1),
  briefText,
}).superRefine((pattern, context) => {
  const total = pattern.doses.reduce((sum, entry) => sum + entry.prescribedDoses, 0);
  if (total !== pattern.timesPerDay) {
    context.addIssue({
      code: 'custom',
      path: ['doses'],
      message: 'The doses must add up to timesPerDay. A rule moves doses and never changes how many.',
    });
  }
  const used = pattern.doses.flatMap((entry) => [entry.slot, ...(entry.alternatives ?? [])]);
  if (new Set(used).size !== used.length) {
    context.addIssue({ code: 'custom', path: ['doses'], message: 'A slot appears twice in one pattern.' });
  }
});

const when = z.union([
  z.literal('always'),
  z.strictObject({ slot }),
  z.strictObject({ atcCodes: z.array(atcCode).min(1) }),
]);

const warning = z.strictObject({
  id: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  when,
  audience: z.literal('pharmacist'),
  templateId,
  briefText,
});

const escalation = z.strictObject({
  to: z.enum(['pharmacist', 'prescriber']),
  when: z.literal('always'),
  briefText,
});

const review = z.union([
  z.strictObject({ status: z.literal('clinical-draft'), reviewer: z.null(), reason: nonempty }),
  z.strictObject({ status: z.literal('verified'), reviewer: nonempty }),
]);

const frequency = z.strictObject({ min: z.int().positive(), max: z.int().positive().optional() })
  .refine(({ min, max }) => max === undefined || min <= max, 'Frequency bounds must be in order.');
const upperFrequency = (selector) => selector?.max ?? Infinity;
const lowerFrequency = (selector) => selector?.min ?? 1;
export const matchesFrequency = (selector, count) => selector === undefined
  || (Number.isSafeInteger(count) && count >= lowerFrequency(selector) && count <= upperFrequency(selector));

const ruleFields = z.strictObject({
  id: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  version: z.int().positive(),
  drugClass: z.string().regex(/^[a-z][A-Za-z0-9]*$/),
  briefRow: briefText,
  atcPrefixes: z.array(atcPrefix).min(1),
  atcSource: nonempty,
  frequency: frequency.optional(),
  slots: z.array(slotPattern),
  pharmacistTiming: z.enum(['pick-slots', 'spread-doses', 'fixed-clock']).optional(),
  forbiddenSlots: z.array(slot).min(1).optional(),
  minGapHours: z.union([z.number().positive(), missing]),
  food: z.union([z.enum(['with-meal', 'empty-stomach']), missing]),
  labels: z.array(label).min(1),
  warnings: z.array(warning),
  escalate: z.array(escalation),
  templateIds: z.array(templateId).min(1),
  source: nonempty,
  status: z.enum(['clinical-draft', 'verified']),
  reviewer: nonempty.nullable(),
  reason: nonempty.optional(),
});

const overlaps = (left, right) => left.startsWith(right) || right.startsWith(left);

const checkReview = (entry, issue) => {
  const parsed = review.safeParse({
    status: entry.status, reviewer: entry.reviewer, ...(entry.reason === undefined ? {} : { reason: entry.reason }),
  });
  if (!parsed.success) {
    issue(['reviewer'], 'A clinical draft has reviewer: null and a reason. A verified entry names its reviewer.');
  }
};

export const ruleSchema = ruleFields.superRefine((rule, context) => {
  const issue = (path, message) => context.addIssue({ code: 'custom', path, message });
  checkReview(rule, issue);

  if (new Set(rule.labels).size !== rule.labels.length) issue(['labels'], 'A label appears twice.');
  const times = rule.slots.map((pattern) => pattern.timesPerDay);
  if (new Set(times).size !== times.length) issue(['slots'], 'Two patterns share a timesPerDay.');
  if (times.some((count) => !matchesFrequency(rule.frequency, count))) {
    issue(['slots'], 'A slot pattern falls outside the frequency selector.');
  }

  const escalatesTo = new Set(rule.escalate.map((entry) => entry.to));
  if (rule.labels.includes('adjust') !== escalatesTo.has('pharmacist')) {
    issue(['escalate'], 'An Adjust label and an escalation to the pharmacist go together.');
  }
  if (rule.labels.includes('prescriber') !== escalatesTo.has('prescriber')) {
    issue(['escalate'], 'A Prescriber label and an escalation to the prescriber go together.');
  }
  if (rule.slots.length === 0 && !rule.pharmacistTiming
    && !escalatesTo.has('prescriber') && !rule.labels.includes('not-advised')) {
    issue(['slots'], 'A rule with no slot pattern must leave timing to a pharmacist, send the line to a prescriber, or mark it Not advised.');
  }
  if (rule.pharmacistTiming && (rule.slots.length > 0 || escalatesTo.has('prescriber') || rule.labels.includes('not-advised'))) {
    issue(['pharmacistTiming'], 'Pharmacist timing is for a Move or Adjust rule with no slot pattern.');
  }
  if (rule.pharmacistTiming === 'fixed-clock' && (rule.frequency?.min !== 1 || rule.frequency.max !== 1)) {
    issue(['frequency'], 'A fixed clock time requires once-daily dosing.');
  }

  rule.atcPrefixes.forEach((prefix, index) => {
    if (rule.atcPrefixes.slice(0, index).some((other) => overlaps(prefix, other))) {
      issue(['atcPrefixes', index], prefix + ' overlaps another prefix of this rule.');
    }
  });
  const usedSlots = new Set(rule.slots.flatMap((pattern) =>
    pattern.doses.flatMap((entry) => [entry.slot, ...(entry.alternatives ?? [])])));
  if (rule.forbiddenSlots?.some((entry) => usedSlots.has(entry))) {
    issue(['forbiddenSlots'], 'A forbidden slot is also used by a pattern.');
  }
  rule.warnings.forEach((entry, index) => {
    if (!rule.templateIds.includes(entry.templateId)) {
      issue(['warnings', index, 'templateId'], 'A warning template must be listed in templateIds.');
    }
    if (typeof entry.when === 'object' && 'slot' in entry.when && !usedSlots.has(entry.when.slot)) {
      issue(['warnings', index, 'when'], 'No slot pattern of this rule uses ' + entry.when.slot + '.');
    }
    if (typeof entry.when === 'object' && 'atcCodes' in entry.when) {
      for (const code of entry.when.atcCodes) {
        if (!rule.atcPrefixes.some((prefix) => code.startsWith(prefix))) {
          issue(['warnings', index, 'when'], code + ' is outside this rule\'s ATC prefixes.');
        }
      }
    }
  });
});

// A pair of medicines that must be spaced apart. Add one only with a source someone opened.
const interaction = z.strictObject({
  id: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  first: z.array(atcPrefix).min(1),
  second: z.array(atcPrefix).min(1),
  minGapHours: z.number().positive(),
  source: nonempty,
  status: z.enum(['clinical-draft', 'verified']),
  reviewer: nonempty.nullable(),
  reason: nonempty.optional(),
}).superRefine((entry, context) => {
  checkReview(entry, (path, message) => context.addIssue({ code: 'custom', path, message }));
});
export const interactionsSchema = z.array(interaction);

// Checks that need every rule at once: one id per file, one class per rule,
// and no two rules that could claim the same ATC code at the same frequency.
export const ruleBookSchema = z.strictObject({
  rules: z.array(ruleSchema),
  interactions: interactionsSchema,
}).superRefine(({ rules }, context) => {
  const issue = (path, message) => context.addIssue({ code: 'custom', path, message });
  const ids = new Set();
  const classes = new Set();
  rules.forEach((rule, index) => {
    if (ids.has(rule.id)) issue(['rules', index, 'id'], 'Repeated rule id ' + rule.id);
    if (classes.has(rule.drugClass)) issue(['rules', index, 'drugClass'], 'Repeated class ' + rule.drugClass);
    ids.add(rule.id);
    classes.add(rule.drugClass);
    rules.slice(0, index).forEach((earlier) => {
      if (upperFrequency(earlier.frequency) < lowerFrequency(rule.frequency)
        || upperFrequency(rule.frequency) < lowerFrequency(earlier.frequency)) return;
      for (const prefix of rule.atcPrefixes) {
        const clash = earlier.atcPrefixes.find((other) => overlaps(prefix, other));
        if (clash) {
          issue(['rules', index, 'atcPrefixes'],
            prefix + ' overlaps ' + clash + ' in ' + earlier.id + ' at the same frequency.');
        }
      }
    });
  });
});
