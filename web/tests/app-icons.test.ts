import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import manifest from '../app/manifest';
import { appIcons } from '../lib/shell/icons';

const folder = new URL('../public/', import.meta.url);

// Twice the picture changed and its address did not, so phones and browser tabs kept the old logo.
test('an icon with a new picture gets a new address everywhere', () => {
  const files = readdirSync(folder).filter((name) => name.startsWith('icon-'));
  for (const file of files) {
    const hash = createHash('sha256').update(readFileSync(new URL(file, folder))).digest('hex').slice(0, 8);
    expect(file.split('.')[1], file + ' must be renamed').toBe(hash);
  }
  const addresses = files.map((name) => '/' + name).sort();
  expect(Object.values(appIcons).sort()).toEqual(addresses);
  expect(manifest().icons?.map(({ src }) => src).sort()).toEqual(addresses);
  const worker = readFileSync(new URL('sw.js', folder), 'utf8');
  expect((worker.match(/\/icon-[\w.-]+\.png/g) ?? []).sort()).toEqual(addresses);
});
