import { BarcodeFormat, DataMatrixWriter, EncodeHintType, QRCodeWriter } from '@zxing/library';
import type { BitMatrix } from '@zxing/library';
import { expect, test } from 'vitest';
import { drugCatalog, loadDrugs } from '../lib/contracts/drugs';
import { parseGtin } from '../lib/contracts/gtin';
import { decodePixels, lookupGtin, readCode } from '../lib/reading/barcode';
import type { Pixels, ReadCodeEnvironment } from '../lib/reading/barcode';

// GS1's own example data from gs1-syntax-engine src/c-lib/dl.c. Not a real medicine.
const GS = '\x1d';
const gs1Data = '0109520123456788' + '17180426' + '10ABC1' + GS + '2112345';
const exampleGtin = parseGtin('09520123456788');

// Draw a symbol as RGBA pixels with a white quiet zone, the way a photo arrives.
function toPixels(matrix: BitMatrix, scale = 4, margin = 16): Pixels {
  const width = (matrix.getWidth() + margin * 2) * scale;
  const height = (matrix.getHeight() + margin * 2) * scale;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (let y = 0; y < matrix.getHeight(); y += 1) {
    for (let x = 0; x < matrix.getWidth(); x += 1) {
      if (!matrix.get(x, y)) continue;
      for (let dy = 0; dy < scale; dy += 1) {
        for (let dx = 0; dx < scale; dx += 1) {
          const at = (((y + margin) * scale + dy) * width + (x + margin) * scale + dx) * 4;
          data[at] = 0; data[at + 1] = 0; data[at + 2] = 0;
        }
      }
    }
  }
  return { data, width, height };
}

const gs1DataMatrix = () => toPixels(new DataMatrixWriter().encode(
  gs1Data, BarcodeFormat.DATA_MATRIX, 0, 0, new Map([[EncodeHintType.GS1_FORMAT, true]]),
));
const qr = (text: string) => toPixels(new QRCodeWriter().encode(
  text, BarcodeFormat.QR_CODE, 0, 0, new Map(),
), 4, 4);

test('decodes a GS1 DataMatrix from pixels with ZXing and returns the GTIN', () => {
  expect(decodePixels(gs1DataMatrix())).toMatchObject({
    kind: 'code', gtin: exampleGtin, format: 'data_matrix',
  });
});

test('decodes a GS1 DataMatrix that sits near a corner of a larger photo', () => {
  // ZXing alone misses this one: its DataMatrix detector starts from the middle of the image.
  const symbol = gs1DataMatrix();
  const width = symbol.width * 4;
  const height = symbol.height * 3;
  const data = new Uint8ClampedArray(width * height * 4).fill(200);
  const left = width - symbol.width;
  const top = height - symbol.height;
  for (let y = 0; y < symbol.height; y += 1) {
    const row = symbol.data.subarray(y * symbol.width * 4, (y + 1) * symbol.width * 4);
    data.set(row, ((top + y) * width + left) * 4);
  }
  expect(decodePixels({ data, width, height })).toMatchObject({ kind: 'code', gtin: exampleGtin });
});

test('keeps looking for a DataMatrix when the middle of the photo holds a code with no GTIN', () => {
  const symbol = gs1DataMatrix();
  const other = qr('TESTING');
  const width = symbol.width * 4;
  const height = Math.max(symbol.height, other.height) * 3;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  const place = (part: Pixels, left: number, top: number) => {
    for (let y = 0; y < part.height; y += 1) {
      data.set(part.data.subarray(y * part.width * 4, (y + 1) * part.width * 4), ((top + y) * width + left) * 4);
    }
  };
  place(other, Math.floor((width - other.width) / 2), Math.floor((height - other.height) / 2));
  place(symbol, width - symbol.width, height - symbol.height);
  expect(decodePixels({ data, width, height })).toMatchObject({ kind: 'code', gtin: exampleGtin });
});

test.each(['center', 'corner'])('ZXing rejects disagreeing DataMatrix and QR GTINs with the matrix at the %s', (position) => {
  const matrix = gs1DataMatrix();
  const link = qr('https://id.gs1.org/01/12312312312333');
  const width = matrix.width * 4;
  const height = Math.max(matrix.height, link.height) * 4;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  const place = (part: Pixels, left: number, top: number) => {
    for (let y = 0; y < part.height; y += 1) {
      const row = part.data.subarray(y * part.width * 4, (y + 1) * part.width * 4);
      data.set(row, ((top + y) * width + left) * 4);
    }
  };
  place(link, 0, 0);
  if (position === 'center') {
    place(matrix, Math.floor((width - matrix.width) / 2), Math.floor((height - matrix.height) / 2));
  } else {
    place(matrix, width - matrix.width, height - matrix.height);
  }
  expect(decodePixels({ data, width, height })).toEqual({ kind: 'no-code', reason: 'conflicting-gtins' });
});

test('returns "not found" for an image too small to crop', () => {
  expect(decodePixels({ data: new Uint8ClampedArray(3 * 3 * 4).fill(255), width: 3, height: 3 }))
    .toEqual({ kind: 'no-code', reason: 'not-found' });
});

test('decodes a QR code that holds a GS1 Digital Link', () => {
  expect(decodePixels(qr('https://id.gs1.org/01/09520123456788/10/ABC1/21/12345?17=180426')))
    .toMatchObject({ kind: 'code', gtin: exampleGtin, format: 'qr_code' });
});

test('returns a typed "no code" for a blank photo and for a code with no GTIN', () => {
  const blank = { data: new Uint8ClampedArray(200 * 200 * 4).fill(255), width: 200, height: 200 };
  expect(decodePixels(blank)).toEqual({ kind: 'no-code', reason: 'not-found' });
  expect(decodePixels(qr('TESTING'))).toEqual({ kind: 'no-code', reason: 'no-gtin' });
  expect(() => decodePixels({ data: new Uint8ClampedArray(3), width: 2, height: 2 }))
    .toThrow(/RGBA/);
});

test('looks the GTIN up in shared/drugs.json, by its GTIN-14 form', () => {
  const at = drugCatalog.drugs.findIndex((drug) => drug.id === 'metformin');
  const input = structuredClone(drugCatalog) as unknown as { drugs: Record<string, unknown>[] };
  input.drugs[at].gtin = { value: '9520123456788', source: 'test fixture: GS1 example GTIN' };
  const parsed = loadDrugs(input);
  if (!parsed.success) throw parsed.error;
  expect(lookupGtin(exampleGtin!, parsed.data)).toMatchObject({ kind: 'match', drug: { id: 'metformin' } });
  expect(lookupGtin(parseGtin('12312312312333')!, parsed.data))
    .toEqual({ kind: 'not-in-database', gtin: '12312312312333' });
  // The GS1 example GTIN is absent from the real package catalog.
  expect(lookupGtin(exampleGtin!)).toEqual({ kind: 'not-in-database', gtin: exampleGtin });
});

test('the drug database refuses a GTIN with a wrong check digit, or one GTIN written twice', () => {
  const input = structuredClone(drugCatalog) as unknown as { drugs: Record<string, unknown>[] };
  input.drugs[0].gtin = { value: '09520123456789', source: 'test fixture' };
  expect(loadDrugs(input).success).toBe(false);
  input.drugs[0].gtin = { value: '09520123456788', source: 'test fixture' };
  input.drugs[1].gtin = { value: '9520123456788', source: 'test fixture' };
  expect(loadDrugs(input).success).toBe(false);
});

const photo = new Blob(['not decoded in this test']);
type Detected = { rawValue: string; format: string }[];
function detector(supported: string[], found: Detected) {
  const calls: string[][] = [];
  class FakeDetector {
    static async getSupportedFormats() { return supported; }
    constructor(options: { formats: string[] }) { calls.push(options.formats); }
    async detect() { return found; }
  }
  return { FakeDetector, calls };
}
const environment = (overrides: Partial<ReadCodeEnvironment>): ReadCodeEnvironment => ({
  BarcodeDetector: undefined,
  rasterize: async () => gs1DataMatrix(),
  ...overrides,
});

test('readCode uses the browser BarcodeDetector first, asking only for formats it supports', async () => {
  const { FakeDetector, calls } = detector(['qr_code', 'ean_13', 'aztec'], [
    { rawValue: '2112345678900', format: 'ean_13' },
  ]);
  const rasterize = async (): Promise<Pixels> => { throw new Error('ZXing should not run'); };
  expect(await readCode(photo, environment({ BarcodeDetector: FakeDetector, rasterize })))
    .toEqual({ kind: 'code', gtin: '02112345678900', format: 'ean_13', raw: '2112345678900' });
  expect(calls).toEqual([['qr_code', 'ean_13']]);
});

test('readCode falls back to ZXing when BarcodeDetector is missing, unsupported, or finds nothing', async () => {
  const expected = { kind: 'code', gtin: exampleGtin, format: 'data_matrix' };
  expect(await readCode(photo, environment({}))).toMatchObject(expected);
  const none = detector(['aztec'], []);
  expect(await readCode(photo, environment({ BarcodeDetector: none.FakeDetector }))).toMatchObject(expected);
  expect(none.calls).toEqual([]);
  const empty = detector(['data_matrix'], []);
  expect(await readCode(photo, environment({ BarcodeDetector: empty.FakeDetector }))).toMatchObject(expected);
});

test('readCode asks ZXing when BarcodeDetector reads only a code with no GTIN', async () => {
  const { FakeDetector } = detector(['qr_code'], [{ rawValue: 'TESTING', format: 'qr_code' }]);
  expect(await readCode(photo, environment({ BarcodeDetector: FakeDetector })))
    .toMatchObject({ kind: 'code', gtin: exampleGtin, format: 'data_matrix' });
  const blank = async () => ({ data: new Uint8ClampedArray(200 * 200 * 4).fill(255), width: 200, height: 200 });
  expect(await readCode(photo, environment({ BarcodeDetector: FakeDetector, rasterize: blank })))
    .toEqual({ kind: 'no-code', reason: 'no-gtin' });
});

test('readCode keeps the BarcodeDetector answer when two codes on one box disagree', async () => {
  const { FakeDetector } = detector(['ean_13', 'data_matrix'], [
    { rawValue: '2112345678900', format: 'ean_13' },
    { rawValue: ']d2' + gs1Data, format: 'data_matrix' },
  ]);
  expect(await readCode(photo, environment({ BarcodeDetector: FakeDetector })))
    .toEqual({ kind: 'no-code', reason: 'conflicting-gtins' });
});

test('readCode rejects a conflicting GS1 element string even beside a clean EAN-13', async () => {
  const { FakeDetector } = detector(['ean_13', 'data_matrix'], [
    { rawValue: '2112345678900', format: 'ean_13' },
    { rawValue: ']d201095201234567880112312312312333', format: 'data_matrix' },
  ]);
  const rasterize = async (): Promise<Pixels> => { throw new Error('ZXing should not run'); };
  expect(await readCode(photo, environment({ BarcodeDetector: FakeDetector, rasterize })))
    .toEqual({ kind: 'no-code', reason: 'conflicting-gtins' });
});

test('readCode returns "image unreadable" when the photo cannot be drawn', async () => {
  expect(await readCode(photo, environment({ rasterize: async () => null })))
    .toEqual({ kind: 'no-code', reason: 'image-unreadable' });
});
