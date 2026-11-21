import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { compileReflowData } from '../scripts/compile-reflow-data.mjs';

let temp;
let paths;

beforeEach(async () => {
  temp = await mkdtemp(join(tmpdir(), 'reflow-data-'));
  paths = {
    rulesDir: join(temp, 'rules'),
    sharedDir: join(temp, 'shared'),
    outputDir: join(temp, 'generated'),
  };
  await mkdir(paths.rulesDir);
  await mkdir(join(paths.sharedDir, 'templates', 'ar'), { recursive: true });
});

afterEach(async () => {
  await rm(temp, { recursive: true, force: true });
});

// A complete rule by the U13 schema. YAML reads JSON, so the fixture is written as JSON.
const exampleRule = {
  id: 'example', version: 1, drugClass: 'example', briefRow: 'Fixture', atcPrefixes: ['A10BA02'],
  atcSource: 'Fixture',
  slots: [{ timesPerDay: 1, doses: [{ slot: 'iftar', prescribedDoses: 1 }], briefText: 'Fixture' }],
  minGapHours: { value: null, reason: 'Fixture' }, food: { value: null, reason: 'Fixture' },
  labels: ['move'], warnings: [], escalate: [], templateIds: ['plan.line.move'],
  source: 'Fixture', status: 'clinical-draft', reviewer: null, reason: 'Fixture',
};

test('compiles YAML and preserves the shared template path and text', async () => {
  await writeFile(join(paths.rulesDir, 'example.yaml'), JSON.stringify(exampleRule));
  await writeFile(join(paths.rulesDir, 'interactions.yaml'), '');
  const json = '{"heading":"ريفلو"}\n';
  await writeFile(join(paths.sharedDir, 'templates', 'ar', 'example.json'), json);

  await compileReflowData(paths);

  expect(JSON.parse(await readFile(join(paths.outputDir, 'rules', 'example.json'), 'utf8')))
    .toEqual(exampleRule);
  expect(JSON.parse(await readFile(join(paths.outputDir, 'rules', 'interactions.json'), 'utf8')))
    .toEqual([]);
  expect(await readFile(join(paths.outputDir, 'shared', 'templates', 'ar', 'example.json'), 'utf8'))
    .toBe(json);
});

test('rejects a rule without a source before writing generated files', async () => {
  await writeFile(join(paths.rulesDir, 'broken.yaml'), 'id: broken\nversion: 1\nreviewer: null\n');

  await expect(compileReflowData(paths)).rejects.toThrow(/broken\.yaml.*source/s);
  await expect(readFile(join(paths.outputDir, 'rules', 'broken.json'))).rejects.toMatchObject({
    code: 'ENOENT',
  });
});
