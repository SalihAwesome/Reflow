import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { compileReflowData } from '../scripts/compile-reflow-data.mjs';

test('bundles every template file into its language catalog', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'reflow-templates-'));
  const rulesDir = join(directory, 'rules');
  const sharedDir = join(directory, 'shared');
  const outputDir = join(directory, 'generated');
  try {
    await mkdir(rulesDir);
    for (const [lang, name, id] of [
      ['en', 'format.json', 'format.minutes'],
      ['en', 'next/format.json', 'format.hours'],
      ['ar', 'format.json', 'format.minutes'],
    ]) {
      const templateDir = join(sharedDir, 'templates', lang);
      await mkdir(join(templateDir, 'next'), { recursive: true });
      await writeFile(join(templateDir, name), JSON.stringify({ [id]: { text: id, params: {} } }));
    }

    await compileReflowData({ rulesDir, sharedDir, outputDir });
    const catalogs = JSON.parse(await readFile(join(outputDir, 'templates.json'), 'utf8'));
    expect(catalogs.en.flatMap((file) => Object.keys(file)).sort())
      .toEqual(['format.hours', 'format.minutes']);
    expect(catalogs.ar.flatMap((file) => Object.keys(file))).toEqual(['format.minutes']);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
