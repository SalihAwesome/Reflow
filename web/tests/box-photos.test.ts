import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { decode } from 'jpeg-js';
import { expect, test } from 'vitest';
import { drugCatalog } from '../lib/contracts/drugs';
import { parseGtin } from '../lib/contracts/gtin';
import { decodePixels } from '../lib/reading/barcode';

// U09's check: decode each saved photo in data/boxes/ with @zxing/library,
// and find the GTIN that shared/drugs.json holds for that box.
const boxesDir = fileURLToPath(new URL('../../data/boxes/', import.meta.url));
const files = readdirSync(boxesDir).filter((name) => name !== 'README.md');
const photos = files.filter((name) => /\.jpe?g$/i.test(name));

test('data/boxes/ holds only JPEG photos', () => {
  expect(files.filter((name) => !photos.includes(name))).toEqual([]);
});

test('decodes each saved box photo and finds the GTIN that shared/drugs.json holds', () => {
  expect(
    photos,
    'NEEDS HUMAN: data/boxes/ has no box photos yet. The team photographs the five demo boxes, '
      + 'and writes each file name and GTIN into shared/drugs.json.',
  ).not.toEqual([]);
  for (const name of photos) {
    const drug = drugCatalog.drugs.find((entry) => entry.photo.value === name);
    expect(drug, name + ' has no entry in shared/drugs.json whose photo is this file').toBeDefined();
    const expected = drug!.gtin.value === null ? null : parseGtin(drug!.gtin.value);
    expect(expected, name + ': shared/drugs.json holds no GTIN for ' + drug!.id).not.toBeNull();
    const image = decode(readFileSync(boxesDir + name), { useTArray: true, formatAsRGBA: true });
    expect(decodePixels(image), name).toMatchObject({ kind: 'code', gtin: expected });
  }
});
