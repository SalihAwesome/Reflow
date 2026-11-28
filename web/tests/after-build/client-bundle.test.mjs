import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { SENTINEL_KEY, scanClientBundle } from '../../scripts/scan-client-bundle.mjs';

// Run after `npm run build` with FIREWORKS_API_KEY set to the sentinel. CI does both in one step.
const staticDir = fileURLToPath(new URL('../../.next/static/', import.meta.url));

test('the build ran with the sentinel key', () => {
  expect(process.env.FIREWORKS_API_KEY).toBe(SENTINEL_KEY);
});

test('web/.next/static holds neither the sentinel key nor any code from web/lib/ai/', async () => {
  const { files, leaks } = await scanClientBundle(staticDir);
  console.log('Scanned ' + files + ' files in .next/static. Leaks: ' + JSON.stringify(leaks));
  expect(files).toBeGreaterThan(0);
  expect(leaks).toEqual([]);
});
