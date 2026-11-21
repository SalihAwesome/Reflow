import { readdir, readFile } from 'node:fs/promises';
import { join, relative } from 'node:path';

export const SENTINEL_KEY = 'REFLOW_SENTINEL_KEY_0000';
// Keep the last needle equal to AI_BOUNDARY_MARKER in web/lib/ai/box-reader.ts. A test checks it.
export const LEAK_NEEDLES = [SENTINEL_KEY, 'lib/ai/', 'reflow:web/lib/ai'];

async function listFiles(directory) {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await listFiles(path));
    else if (entry.isFile()) files.push(path);
  }
  return files;
}

// Returns every file under `directory` that holds one of the needles.
export async function scanClientBundle(directory, needles = LEAK_NEEDLES) {
  const files = await listFiles(directory);
  const leaks = [];
  for (const path of files) {
    const text = await readFile(path, 'latin1');
    for (const needle of needles) {
      if (text.includes(needle)) leaks.push({ file: relative(directory, path), needle });
    }
  }
  return { files: files.length, leaks };
}
