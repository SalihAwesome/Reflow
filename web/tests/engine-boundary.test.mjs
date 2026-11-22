import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';
import { beforeAll, expect, test } from 'vitest';

const web = fileURLToPath(new URL('../', import.meta.url));
const eslint = new ESLint({ cwd: web });
const engineFile = { filePath: 'lib/engine/boundary-check.ts' };

beforeAll(async () => {
  // Initialize Next's ESLint config and TypeScript parser before timing assertions.
  await eslint.lintText('void 0;', engineFile);
}, 60_000);

test('rejects AI imports, network packages, and network globals in the engine', async () => {
  const [result] = await eslint.lintText(`
import '../ai/reader';
import 'next/server';
import 'node:https';
void fetch;
void XMLHttpRequest;
void globalThis.WebSocket;
`, engineFile);

  const messages = result.messages.map(({ line, ruleId }) => [line, ruleId]);
  const pathErrors = messages.filter(([, ruleId]) => ruleId === 'import/no-restricted-paths');

  // Check the resolved package boundary independently of the raw import check.
  expect(pathErrors).toEqual([[3, 'import/no-restricted-paths']]);
  expect(messages.filter(([, ruleId]) => ruleId !== 'import/no-restricted-paths')).toEqual([
    [2, 'no-restricted-imports'],
    [3, 'no-restricted-imports'],
    [4, 'no-restricted-imports'],
    [5, 'no-restricted-globals'],
    [6, 'no-restricted-globals'],
    [7, 'no-restricted-globals'],
  ]);
});

test('allows a pure dependency in the engine and fetch elsewhere', async () => {
  const [engine] = await eslint.lintText("import 'zod';", engineFile);
  const [app] = await eslint.lintText('void fetch;', {
    filePath: 'app/boundary-check.ts',
  });

  expect(engine.messages).toEqual([]);
  expect(app.messages).toEqual([]);
});

test('only the clock module may read the wall clock directly', async () => {
  const code = 'void Date.now(); void new Date(); void new Date(0);';
  const [app] = await eslint.lintText(code, { filePath: 'app/clock-check.ts' });
  const [clock] = await eslint.lintText(code, { filePath: 'lib/clock/clock-check.ts' });
  expect(app.messages.map(({ ruleId }) => ruleId)).toEqual(['no-restricted-properties', 'no-restricted-syntax']);
  expect(clock.messages).toEqual([]);
});
