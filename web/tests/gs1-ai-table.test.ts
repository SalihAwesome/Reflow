import { readFile } from 'node:fs/promises';
import { expect, test } from 'vitest';
import { buildTable, tablePath } from '../scripts/gs1-ai-table.mjs';

test('shared/gs1-ai.json matches the GS1 syntax dictionary in docs/sources', async () => {
  expect(await readFile(tablePath, 'utf8')).toBe(await buildTable());
});

test('the table holds the AIs the parser relies on, as the dictionary defines them', async () => {
  const { ais } = JSON.parse(await buildTable()) as {
    ais: Record<string, { fnc1: boolean; numeric: boolean; min: number; max: number }>;
  };
  expect(ais['01']).toEqual({ fnc1: false, numeric: true, min: 14, max: 14 });
  expect(ais['17']).toEqual({ fnc1: false, numeric: true, min: 6, max: 6 });
  expect(ais['10']).toEqual({ fnc1: true, numeric: false, min: 1, max: 20 });
  expect(ais['21']).toEqual({ fnc1: true, numeric: false, min: 1, max: 20 });
  // The parser finds each AI by its digits, so no AI may start another.
  const keys = Object.keys(ais);
  expect(keys.filter((a) => keys.some((b) => a !== b && b.startsWith(a)))).toEqual([]);
});
