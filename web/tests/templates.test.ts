import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { loadRuleBook } from '../scripts/compile-reflow-data.mjs';
import { listOpenReviews } from '../scripts/list-template-reviews.mjs';
import { planTemplateIds } from '../lib/engine';
import { renderTemplate } from '../lib/messages';

// U14's check. Every patient string comes from shared/templates/<lang>/<feature>.json.

type Template = {
  text: string;
  params: Record<string, string>;
  reviewedBy?: string | null;
  reviewReason?: string;
  status?: string;
  source?: string;
};
type Catalog = Record<string, Template>;

const sharedDir = fileURLToPath(new URL('../../shared/', import.meta.url));
const templatesDir = join(sharedDir, 'templates');
const rulesDir = fileURLToPath(new URL('../../rules/', import.meta.url));
const langs = ['en', 'ar'] as const;

async function loadLanguage(lang: string): Promise<Map<string, Catalog>> {
  const files = new Map<string, Catalog>();
  const names = (await readdir(join(templatesDir, lang))).filter((name) => name.endsWith('.json')).sort();
  for (const name of names) {
    files.set(name, JSON.parse(await readFile(join(templatesDir, lang, name), 'utf8')) as Catalog);
  }
  return files;
}

const catalogs = { en: await loadLanguage('en'), ar: await loadLanguage('ar') };
const merged = (lang: 'en' | 'ar') => new Map(
  [...catalogs[lang].values()].flatMap((file) => Object.entries(file)),
);
const all = { en: merged('en'), ar: merged('ar') };

// The console file holds the pharmacist-only templates. The repo owner chose on
// 2026-11-22 that the word check covers every other English template: the brief's
// console warnings say "often reduced" and "may need reducing", which a pharmacist
// reads and a patient never does.
const consoleFile = 'console.json';
const patientTemplates = (lang: 'en' | 'ar') => [...catalogs[lang]]
  .filter(([name]) => name !== consoleFile)
  .flatMap(([name, file]) => Object.entries(file).map(([id, entry]) => ({ name, id, entry })));

const readShared = async <T,>(name: string) => JSON.parse(await readFile(join(sharedDir, name), 'utf8')) as T;
const eventTypes = await readShared<{ levels: { value: Record<string, string> } }>('event-types.json');
const slots = await readShared<{ ids: string[] }>('slots.json');

const kebab = (id: string) => id.replace(/[A-Z]/g, (letter) => '-' + letter.toLowerCase());

describe('every template exists in both languages with the same parameters', () => {
  test('both languages have the same feature files and the same ids in each', () => {
    expect([...catalogs.ar.keys()]).toEqual([...catalogs.en.keys()]);
    for (const [name, file] of catalogs.en) {
      expect(Object.keys(catalogs.ar.get(name) ?? {}).sort(), name).toEqual(Object.keys(file).sort());
    }
  });

  test('every id has the same parameter names and kinds in English and Arabic', () => {
    for (const [id, entry] of all.en) {
      expect(all.ar.get(id)?.params, id).toEqual(entry.params);
    }
  });

  test('no id appears in two feature files', () => {
    for (const lang of langs) {
      const count = [...catalogs[lang].values()].reduce((sum, file) => sum + Object.keys(file).length, 0);
      expect(all[lang].size, lang).toBe(count);
    }
  });

  test('every template has reviewedBy, and a reason when it is null', () => {
    for (const lang of langs) {
      for (const [id, entry] of all[lang]) {
        expect(Object.hasOwn(entry, 'reviewedBy'), lang + ' ' + id).toBe(true);
        if (entry.reviewedBy === null) expect(entry.reviewReason, lang + ' ' + id).toMatch(/\S/);
      }
    }
  });

  test('a template that copies a clinical rule from the brief is a clinical draft with a source', () => {
    for (const lang of langs) {
      for (const [id, entry] of all[lang]) {
        if (entry.status === undefined && entry.source === undefined) continue;
        expect(entry.status, lang + ' ' + id).toBe('clinical-draft');
        expect(entry.source, lang + ' ' + id).toMatch(/^docs\/project-brief\.md, /);
        expect(all[lang === 'en' ? 'ar' : 'en'].get(id)?.source, id).toBe(entry.source);
      }
    }
  });

  test('every text is NFC and holds no zero-width or bidi control character', () => {
    const hidden = /[​-‏‪-‮⁦-⁩﻿]/u;
    for (const lang of langs) {
      for (const [id, entry] of all[lang]) {
        expect(entry.text.normalize('NFC'), lang + ' ' + id).toBe(entry.text);
        expect(hidden.test(entry.text), lang + ' ' + id).toBe(false);
      }
    }
  });
});

describe('every id the code and the rules name has a template', () => {
  test('every templateIds entry in rules/ has a template in both languages', async () => {
    const book = await loadRuleBook(rulesDir);
    const ids = book.rules.flatMap((rule) => rule.templateIds);
    expect(ids.length).toBeGreaterThan(0);
    for (const id of ids) {
      for (const lang of langs) expect(all[lang].has(id), lang + ' ' + id).toBe(true);
    }
  });

  test('both levothyroxine timing templates say to take it on an empty stomach', async () => {
    const book = await loadRuleBook(rulesDir);
    const rule = book.rules.find(({ id }) => id === 'levothyroxine');
    expect(rule?.templateIds).toEqual(['plan.line.empty-stomach', 'plan.line.before-suhoor.empty-stomach']);
    for (const id of rule?.templateIds ?? []) {
      expect(all.en.get(id)?.text, id).toContain('empty stomach');
      expect(all.ar.get(id)?.text, id).toContain('معدة فارغة');
    }
  });

  test('every template id of the plan engine has a template in both languages', () => {
    for (const id of Object.values(planTemplateIds)) {
      for (const lang of langs) expect(all[lang].has(id), lang + ' ' + id).toBe(true);
    }
  });

  test('every slot and every label has a name in both languages', async () => {
    const labels = await readShared<{ ids: string[] }>('labels.json');
    const ids = [
      ...slots.ids.map((slot) => 'plan.slot.' + slot),
      ...labels.ids.map((label) => 'plan.label.' + label),
    ];
    for (const id of ids) {
      for (const lang of langs) expect(all[lang].has(id), lang + ' ' + id).toBe(true);
    }
  });

  test('every alert type has a title and a next step in both languages', () => {
    const ids = Object.keys(eventTypes.levels.value).flatMap((event) => [
      'alerts.' + kebab(event) + '.title', 'alerts.' + kebab(event) + '.next',
    ]);
    // The original D10 catalog still has 24 templates. U22 adds two for symptoms without a reading.
    expect(ids.filter((id) => !id.startsWith('alerts.alarming-symptom.'))).toHaveLength(24);
    expect(ids).toContain('alerts.alarming-symptom.title');
    expect(ids).toContain('alerts.alarming-symptom.next');
    for (const id of ids) {
      for (const lang of langs) expect(all[lang].has(id), lang + ' ' + id).toBe(true);
    }
  });

  test('the brief\'s patient lines have templates', () => {
    const ids = [
      'plan.status.waiting-for-pharmacist', 'plan.line.pharmacist-decides', 'plan.line.waiting-for-doctor',
      'plan.fasting-not-advised', 'countdown.next', 'countdown.in-hours-minutes', 'countdown.in-minutes',
      'notifications.suhoor-deadline', 'safety.break-fast.title', 'safety.break-fast.low',
      'safety.break-fast.high', 'safety.break-fast.symptoms', 'safety.break-fast.emergency',
      'safety.religious.ask-a-scholar',
    ];
    for (const id of ids) {
      for (const lang of langs) expect(all[lang].has(id), lang + ' ' + id).toBe(true);
    }
    expect(all.en.get('plan.fasting-not-advised')?.text).toBe('Fasting not advised. Pharmacist decides.');
    expect(all.en.get('notifications.suhoor-deadline')?.text)
      .toBe('Suhoor ends in {{minutes}} min. Take your suhoor medicines now.');
  });

  test('the break-the-fast symptoms use the brief\'s words, as examples', async () => {
    const brief = await readFile(fileURLToPath(new URL('../../docs/project-brief.md', import.meta.url)), 'utf8');
    const symptoms = 'symptoms such as shaking, sweating, confusion or fainting';
    expect(brief).toContain(symptoms);
    for (const id of ['plan.fast-anyway.break-fast-rules', 'safety.break-fast.symptoms']) {
      expect(all.en.get(id)?.text, id).toContain(symptoms);
    }
  });

  test('the break-the-fast thresholds are parameters, never typed into a template', () => {
    for (const lang of langs) {
      for (const id of ['safety.break-fast.low', 'safety.break-fast.high']) {
        const entry = all[lang].get(id);
        expect(entry?.params, lang + ' ' + id).toEqual({ mgdl: 'number', mmol: 'number' });
        expect(entry?.text, lang + ' ' + id).not.toMatch(/[0-9٠-٩]/u);
      }
    }
  });
});

describe('no template tells the patient to skip, stop, reduce, or pause a medicine', () => {
  // Stems, so that "reduced", "reducing", "stopped", and "paused" fail as well.
  const english = /skip|stop|reduc|paus|don['’]?t take|do not take/i;

  test('no English patient template holds a forbidden word', () => {
    const found = patientTemplates('en')
      .filter(({ entry }) => english.test(entry.text))
      .map(({ name, id }) => name + ' ' + id);
    expect(found).toEqual([]);
  });

  test('the word check fails on a forbidden word', () => {
    for (const text of ['Skip this dose', 'Stop metformin', 'Reduce the dose', 'Dose reduced',
      'Pause it', "Don't take it", 'Don’t take it', 'Dont take it', 'Do not take it']) {
      expect(english.test(text), text).toBe(true);
    }
  });

  // Not in the plan's check: the same meaning in Arabic, after the vowel marks and
  // the tatweel are removed and the alef forms are folded.
  const fold = (text: string) => text.normalize('NFC')
    .replace(/[ً-ْٰـ]/gu, '')
    .replace(/[أإآ]/gu, 'ا');
  const arabic = ['لا تاخذ', 'لا تتناول', 'اوقف', 'توقف', 'تخط', 'قلل', 'اخفض', 'خفف', 'تخفيض'];

  test('no Arabic patient template tells the patient to skip, stop, reduce, or not take a medicine', () => {
    const found = patientTemplates('ar')
      .filter(({ entry }) => arabic.some((word) => fold(entry.text).includes(word)))
      .map(({ name, id }) => name + ' ' + id);
    expect(found).toEqual([]);
    expect(arabic.some((word) => fold('لا تأخذْ هذا الدواء').includes(word))).toBe(true);
  });

  test('console.json holds only console ids, and no console id lives elsewhere', () => {
    for (const lang of langs) {
      for (const [name, file] of catalogs[lang]) {
        for (const id of Object.keys(file)) {
          expect(id.startsWith('console.'), lang + ' ' + name + ' ' + id).toBe(name === consoleFile);
        }
      }
    }
  });
});

describe('templates render in both languages', () => {
  test('a slot parameter renders as the slot name in the reader\'s language', () => {
    expect(renderTemplate('countdown.due-now', { slot: 'iftar' }, 'en')).toBe('Time for your Iftar medicines');
    expect(renderTemplate('countdown.due-now', { slot: 'iftar' }, 'ar')).toBe('حان وقت أدوية الإفطار');
  });

  test('every template renders in both languages', () => {
    const sample = { number: 2, slot: 'suhoor', time: '2027-02-10T15:00:00.000Z' } as const;
    for (const lang of langs) {
      for (const [id, entry] of all[lang]) {
        const params = Object.fromEntries(Object.entries(entry.params)
          .map(([key, kind]) => [key, sample[kind as keyof typeof sample]]));
        expect(renderTemplate(id, params as never, lang), lang + ' ' + id).not.toMatch(/{{|}}/);
      }
    }
  });
});

describe('the check lists every template with no reviewer', () => {
  test('lists exactly the templates whose reviewedBy is null in either language', async () => {
    const open = await listOpenReviews(sharedDir);
    const expected = langs.flatMap((lang) => [...catalogs[lang]].flatMap(([name, file]) => Object.entries(file)
      .filter(([, entry]) => entry.reviewedBy === null)
      .map(([id]) => ({ lang, file: name, id }))));
    expect(open).toEqual(expected);
    expect(open.length).toBeGreaterThan(0);
  });
});
