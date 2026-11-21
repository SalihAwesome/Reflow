import { z } from 'zod';
import drugs from '../../generated/shared/drugs.json';
import { missingSchema } from './index';
import { parseGtin } from './gtin';

// U08: the demo drug database. Each fact is sourced, a clinical draft, or missing with a reason.
const nonempty = z.string().trim().min(1);
const verified = <T extends z.ZodType>(value: T) => z.strictObject({
  status: z.literal('verified'),
  value,
  source: nonempty,
});
const clinicalDraft = <T extends z.ZodType>(value: T) => z.strictObject({
  status: z.literal('clinical-draft'),
  value,
  source: nonempty,
  reviewer: z.null(),
  reason: nonempty,
});
// A value read from a document or a box, with the document or box named.
const sourced = <T extends z.ZodType>(value: T) => z.strictObject({ value, source: nonempty });
const known = <T extends z.ZodType>(value: T) =>
  z.union([verified(value), clinicalDraft(value), missingSchema]);
const fromBox = <T extends z.ZodType>(value: T) => z.union([sourced(value), missingSchema]);

const strengthSchema = z.strictObject({ amount: z.number().positive(), unit: nonempty });
const flag = known(z.boolean());

const drugSchema = z.strictObject({
  id: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  demo: z.boolean(),
  evidence: z.boolean(),
  briefName: z.union([sourced(nonempty), missingSchema]),
  activeIngredient: known(nonempty),
  atc: z.strictObject({
    status: z.literal('verified'),
    code: z.string().regex(/^[A-Z]\d{2}[A-Z]{2}\d{2}$/),
    source: nonempty,
    checkedOn: z.iso.date(),
    note: nonempty.optional(),
  }),
  brand: fromBox(nonempty),
  strength: fromBox(strengthSchema),
  form: fromBox(nonempty),
  releaseType: known(z.enum(['immediate', 'extended'])),
  usualFrequency: known(z.strictObject({ timesPerDay: z.int().positive() })),
  storage: known(nonempty),
  gtin: fromBox(z.string().regex(/^(?:\d{8}|\d{12,14})$/)),
  photo: fromBox(nonempty),
  specialHandling: z.strictObject({
    insulinPen: flag,
    inhaler: flag,
    patch: flag,
    eyeDrops: flag,
    injection: flag,
  }),
  noSplit: z.literal(true).optional(),
}).refine(
  (drug) => (drug.releaseType.value === 'extended') === (drug.noSplit === true),
  { message: 'An extended-release entry carries noSplit: true, and no other entry does.' },
);

const catalogSchema = z.strictObject({
  drugs: z.array(drugSchema).min(1),
}).superRefine(({ drugs: entries }, context) => {
  const ids = new Set<string>();
  const gtins = new Set<string>();
  entries.forEach((drug, index) => {
    if (ids.has(drug.id)) {
      context.addIssue({ code: 'custom', message: 'Repeated id ' + drug.id, path: ['drugs', index, 'id'] });
    }
    ids.add(drug.id);
    if (drug.gtin.value === null) return;
    // U09: compare GTINs in their 14-digit form, so 13 and 14 digits of one GTIN count as one.
    const gtin = parseGtin(drug.gtin.value);
    if (gtin === null) {
      context.addIssue({ code: 'custom', message: 'Wrong GTIN check digit ' + drug.gtin.value, path: ['drugs', index, 'gtin'] });
      return;
    }
    if (gtins.has(gtin)) {
      context.addIssue({ code: 'custom', message: 'Repeated GTIN ' + gtin, path: ['drugs', index, 'gtin'] });
    }
    gtins.add(gtin);
  });
});

export type Drug = z.infer<typeof drugSchema>;
export type DrugCatalog = z.infer<typeof catalogSchema>;
export const loadDrugs = (input: unknown = drugs) => catalogSchema.safeParse(input);

function requireCatalog(result: ReturnType<typeof loadDrugs>): DrugCatalog {
  if (result.success) return result.data;
  throw new Error('drugs.json: invalid drug database', { cause: result.error });
}

export const drugCatalog = requireCatalog(loadDrugs());
