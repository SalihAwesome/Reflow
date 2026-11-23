import { mkdir, readdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseDocument } from 'yaml';
import { z } from 'zod';
import { interactionsSchema, ruleBookSchema, ruleSchema } from '../lib/contracts/rule-schema.mjs';

async function findJsonFiles(directory, { missingAllowed = false } = {}) {
  let entries;
  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch (error) {
    if (missingAllowed && error.code === 'ENOENT') return [];
    throw error;
  }

  const files = [];
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await findJsonFiles(path));
    if (entry.isFile() && entry.name.endsWith('.json')) files.push(path);
  }
  return files;
}

// Parses one YAML file in rules/. A rule file's name is its id.
export function parseRuleFile(text, name) {
  try {
    const document = parseDocument(text);
    if (document.errors.length) throw document.errors[0];

    const value = document.toJS();
    if (name === 'interactions.yaml') return interactionsSchema.parse(value ?? []);
    const rule = ruleSchema.parse(value);
    if (rule.id + '.yaml' !== name) throw new Error('the file name must be the rule id, ' + rule.id + '.yaml');
    return rule;
  } catch (error) {
    throw new Error(name + ': ' + error.message, { cause: error });
  }
}

// Loads every rule file and the interactions, and checks them together.
export async function loadRuleBook(rulesDir) {
  const entries = await readdir(rulesDir, { withFileTypes: true });
  const rules = [];
  let interactions = [];
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const { name } = entry;
    if (!entry.isFile() || !name.endsWith('.yaml')) continue;
    const path = join(rulesDir, name);
    // parseRuleFile names the file in its error.
    const data = parseRuleFile(await readFile(path, 'utf8'), name);
    if (name === 'interactions.yaml') interactions = data;
    else rules.push(data);
  }
  const book = ruleBookSchema.safeParse({ rules, interactions });
  if (!book.success) throw new Error(rulesDir + ': ' + z.prettifyError(book.error), { cause: book.error });
  return book.data;
}

export async function compileReflowData({ rulesDir, sharedDir, outputDir, seedDir }) {
  const files = new Map();
  const catalogs = { en: [], ar: [] };
  const book = await loadRuleBook(rulesDir);
  for (const rule of book.rules) {
    files.set(join(outputDir, 'rules', rule.id + '.json'), JSON.stringify(rule, null, 2) + '\n');
  }
  files.set(join(outputDir, 'rules', 'interactions.json'), JSON.stringify(book.interactions, null, 2) + '\n');
  files.set(join(outputDir, 'rules.json'), JSON.stringify(book) + '\n');
  files.set(join(outputDir, 'rule.schema.json'),
    JSON.stringify(z.toJSONSchema(ruleSchema, { io: 'input' }), null, 2) + '\n');

  for (const path of await findJsonFiles(sharedDir)) {
    const content = await readFile(path, 'utf8');
    let data;
    try {
      data = JSON.parse(content);
    } catch (error) {
      throw new Error(path + ': ' + error.message, { cause: error });
    }
    const name = relative(sharedDir, path);
    const [directory, lang] = name.split(sep);
    if (directory === 'templates' && (lang === 'en' || lang === 'ar')) {
      catalogs[lang].push(data);
    }
    files.set(join(outputDir, 'shared', name), content);
  }
  files.set(join(outputDir, 'templates.json'), JSON.stringify(catalogs) + '\n');

  if (seedDir) {
    for (const name of ['fake-reading.json', 'fake-window.json', 'fake-shell-preview.json', 'fake-abu-khalid-medicines.json', 'fake-risk-answers.json']) {
      const source = join(seedDir, name);
      const content = await readFile(source, 'utf8');
      if (JSON.parse(content)?.fake !== true) throw new Error(source + ': expected fake: true');
      files.set(join(outputDir, 'seed', name), content);
    }
  }

  for (const [path, content] of files) {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, content);
  }

  for (const name of ['rules', 'shared']) {
    const generated = await findJsonFiles(join(outputDir, name), { missingAllowed: true });
    for (const path of generated) {
      if (!files.has(path)) await unlink(path);
    }
  }
}

async function publishBoxPhotos(boxesDir, publicDir) {
  const entries = await readdir(boxesDir, { withFileTypes: true });
  const photos = new Set(entries
    .filter((entry) => entry.isFile() && /\.jpe?g$/i.test(entry.name))
    .map((entry) => entry.name));

  await mkdir(publicDir, { recursive: true });
  for (const name of photos) {
    await writeFile(join(publicDir, name), await readFile(join(boxesDir, name)));
  }
  for (const entry of await readdir(publicDir, { withFileTypes: true })) {
    if (entry.isFile() && /\.jpe?g$/i.test(entry.name) && !photos.has(entry.name)) {
      await unlink(join(publicDir, entry.name));
    }
  }
}

if (import.meta.main) {
  await compileReflowData({
    rulesDir: fileURLToPath(new URL('../../rules/', import.meta.url)),
    sharedDir: fileURLToPath(new URL('../../shared/', import.meta.url)),
    seedDir: fileURLToPath(new URL('../../supabase/seed/', import.meta.url)),
    outputDir: fileURLToPath(new URL('../generated/', import.meta.url)),
  });
  await publishBoxPhotos(
    fileURLToPath(new URL('../../data/boxes/', import.meta.url)),
    fileURLToPath(new URL('../public/boxes/', import.meta.url)),
  );
}
