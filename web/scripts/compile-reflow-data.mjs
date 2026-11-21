import { mkdir, readdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseDocument } from 'yaml';
import { z } from 'zod';

// U13 adds the rule fields used by the engine. U01 validates shared metadata.
const nonempty = z.string().trim().min(1);
const ruleSchema = z.looseObject({
  id: nonempty,
  version: z.union([z.int().positive(), nonempty]),
  source: nonempty,
  reviewer: nonempty.nullable(),
});
const interactionsSchema = z.array(z.looseObject({ source: nonempty }));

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

async function compileRule(path, name) {
  try {
    const document = parseDocument(await readFile(path, 'utf8'));
    if (document.errors.length) throw document.errors[0];

    const value = document.toJS();
    const data = name === 'interactions.yaml'
      ? interactionsSchema.parse(value ?? [])
      : ruleSchema.parse(value);
    return JSON.stringify(data, null, 2) + '\n';
  } catch (error) {
    throw new Error(path + ': ' + error.message, { cause: error });
  }
}

export async function compileReflowData({ rulesDir, sharedDir, outputDir, seedDir }) {
  const files = new Map();
  const catalogs = { en: [], ar: [] };
  const rules = await readdir(rulesDir, { withFileTypes: true });
  for (const entry of rules) {
    const { name } = entry;
    if (!entry.isFile() || !name.endsWith('.yaml')) continue;
    const output = join(outputDir, 'rules', name.replace(/\.yaml$/, '.json'));
    files.set(output, await compileRule(join(rulesDir, name), name));
  }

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
    for (const name of ['fake-reading.json', 'fake-window.json', 'fake-plan.json']) {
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

if (import.meta.main) {
  await compileReflowData({
    rulesDir: fileURLToPath(new URL('../../rules/', import.meta.url)),
    sharedDir: fileURLToPath(new URL('../../shared/', import.meta.url)),
    seedDir: fileURLToPath(new URL('../../supabase/seed/', import.meta.url)),
    outputDir: fileURLToPath(new URL('../generated/', import.meta.url)),
  });
}
