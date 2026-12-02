import { z } from 'zod';
import catalogs from '../../generated/templates.json';
import {
  medicineIdSchema, slotIdSchema, utcTimeSchema,
  type MedicineId, type SlotId, type UtcTime,
} from '../contracts';
import type { Language } from '../contracts/model';

export type TemplateParams = Readonly<Record<string, number | SlotId | MedicineId | UtcTime>>;
export type MessageProps = { id: string; params: TemplateParams; lang: Language };

const parameterSchemas = {
  number: z.number(),
  slot: slotIdSchema,
  medicine: medicineIdSchema,
  time: utcTimeSchema,
};
const parameterKind = z.enum(['number', 'slot', 'medicine', 'time']);
const template = z.strictObject({
  text: z.string().min(1),
  params: z.record(z.string(), parameterKind),
  // Only a person writes a name here (U14).
  reviewedBy: z.string().trim().min(1).nullable(),
  reviewReason: z.string().trim().min(1).optional(),
  // A template that copies a clinical rule from the brief is a clinical draft and cites it.
  status: z.literal('clinical-draft').optional(),
  source: z.string().trim().min(1).optional(),
}).refine(
  ({ reviewedBy, reviewReason }) => reviewedBy !== null || reviewReason !== undefined,
  { path: ['reviewReason'], message: 'A missing reviewer requires a reason.' },
).refine(
  ({ status, source }) => (status === undefined) === (source === undefined),
  { path: ['source'], message: 'A clinical draft template needs a source, and a source needs the status.' },
);
const catalogFile = z.record(z.string(), template);
const placeholders = /{{([A-Za-z][A-Za-z0-9_]*)}}/g;

function mergeCatalog(files: readonly unknown[], lang: Language) {
  const entries = new Map<string, z.infer<typeof template>>();
  for (const file of files) {
    for (const [id, entry] of Object.entries(catalogFile.parse(file))) {
      if (entries.has(id)) throw new Error('Duplicate template ' + id + ' for ' + lang);
      const names = new Set(Array.from(entry.text.matchAll(placeholders), (match) => match[1]));
      const keys = Object.keys(entry.params);
      if (names.size !== keys.length || keys.some((key) => !names.has(key))) {
        throw new Error('Mismatched parameter declarations for template ' + id);
      }
      entries.set(id, entry);
    }
  }
  return entries;
}

const messages = {
  en: mergeCatalog(catalogs.en, 'en'),
  ar: mergeCatalog(catalogs.ar, 'ar'),
};
const numberingSystem = (lang: Language) => lang === 'ar' ? 'arab' : 'latn';
const timeFormat = { timeZone: 'Asia/Qatar', hour: 'numeric', minute: '2-digit' } as const;

export function renderTemplate(id: string, params: TemplateParams, lang: Language): string {
  const entry = messages[lang].get(id);
  if (!entry) throw new Error('Unknown template ' + id + ' for ' + lang);
  const keys = Object.keys(entry.params);
  if (keys.length !== Object.keys(params).length || keys.some((key) => !Object.hasOwn(params, key))) {
    throw new Error('Mismatched parameters for template ' + id);
  }

  return entry.text.replace(placeholders, (_, key: string) => {
    const kind = entry.params[key];
    const parsed = parameterSchemas[kind].safeParse(params[key]);
    if (!parsed.success) throw new Error('Invalid parameter ' + key + ' for template ' + id);
    if (typeof parsed.data === 'number') {
      return new Intl.NumberFormat(lang, { numberingSystem: numberingSystem(lang) }).format(parsed.data);
    }
    if (kind === 'time') {
      return new Intl.DateTimeFormat(lang, { ...timeFormat, numberingSystem: numberingSystem(lang) }).format(new Date(parsed.data));
    }
    // A slot shows as its name in the reader's language, from plan.json.
    if (kind === 'slot') return renderTemplate('plan.slot.' + parsed.data, {}, lang);
    return parsed.data;
  });
}

export function Message({ id, params, lang }: MessageProps) {
  return <span lang={lang} dir={lang === 'ar' ? 'rtl' : 'ltr'}>{renderTemplate(id, params, lang)}</span>;
}
