import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, vi } from 'vitest';
import { AI_BOUNDARY_MARKER } from '../lib/ai/box-reader';
import { LEAK_NEEDLES, SENTINEL_KEY, scanClientBundle } from '../scripts/scan-client-bundle.mjs';

vi.mock('server-only', () => ({}));

test('the scanner looks for the sentinel key, the lib/ai path, and the AI module marker', () => {
  expect(SENTINEL_KEY).toBe('REFLOW_SENTINEL_KEY_0000');
  expect(LEAK_NEEDLES).toEqual([SENTINEL_KEY, 'lib/ai/', AI_BOUNDARY_MARKER]);
});

test('the scanner finds each planted needle and passes a clean bundle', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'reflow-bundle-'));
  try {
    await mkdir(join(directory, 'chunks'), { recursive: true });
    await writeFile(join(directory, 'chunks', 'clean.js'), 'console.log("ok")');
    const clean = await scanClientBundle(directory);
    expect(clean).toEqual({ files: 1, leaks: [] });

    await writeFile(join(directory, 'chunks', 'key.js'), 'const k="' + SENTINEL_KEY + '"');
    await writeFile(join(directory, 'chunks', 'path.js'), '"[project]/lib/ai/client.ts"');
    await writeFile(join(directory, 'marker.css'), AI_BOUNDARY_MARKER);
    const dirty = await scanClientBundle(directory);
    expect(dirty.files).toBe(4);
    expect(dirty.leaks.map(({ file, needle }) => [file, needle]).sort()).toEqual([
      [join('chunks', 'key.js'), SENTINEL_KEY],
      [join('chunks', 'path.js'), 'lib/ai/'],
      ['marker.css', AI_BOUNDARY_MARKER],
    ].sort());
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
