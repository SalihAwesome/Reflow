import { createCanvas, loadImage } from '@napi-rs/canvas';
import { expect, test } from 'vitest';
import { decodeBitmap, packBitmap, panel } from './bitmap.ts';
import { registerTagFont, renderTagSample } from './render.ts';

test('packs the panel from top to bottom with the left pixel in the high bit and white set to one', () => {
  const pixels = new Uint8ClampedArray(200 * 200 * 4).fill(255);
  for (const offset of [0, 7, 8, 200, 39_999]) pixels.fill(0, offset * 4, offset * 4 + 3);

  const packed = packBitmap(pixels);
  expect(packed).toHaveLength(5000);
  expect([...packed.subarray(0, 3)]).toEqual([0x7e, 0x7f, 0xff]);
  expect(packed[25]).toBe(0x7f);
  expect(packed[4999]).toBe(0xfe);
  expect(decodeBitmap(packed)).toEqual(pixels);
});

test('rejects truncated pixel arrays and truncated bitmaps', () => {
  expect(() => packBitmap(new Uint8ClampedArray(4))).toThrow(RangeError);
  expect(() => decodeBitmap(new Uint8Array(4999))).toThrow(RangeError);
});

test('the bundled Arabic font shapes joined text with narrower glyph advances', () => {
  const context = createCanvas(200, 200).getContext('2d');
  context.direction = 'rtl';
  context.font = `32px "${registerTagFont()}"`;
  const joined = 'الإفطار';
  const isolated = [...joined].join('\u200c');
  expect(context.measureText(joined).width).toBeGreaterThan(0);
  expect(context.measureText(joined).width).toBeLessThan(context.measureText(isolated).width);
});

test.each(['en', 'ar'] as const)('decodes the packed %s sample to its full monochrome panel', async (language) => {
  const sample = renderTagSample(language);
  const image = await loadImage(sample.png);
  expect([image.width, image.height]).toEqual([200, 200]);
  expect(sample.packed).toHaveLength(5000);

  const canvas = createCanvas(panel.width, panel.height);
  const context = canvas.getContext('2d');
  context.drawImage(image, 0, 0);
  const decoded = decodeBitmap(sample.packed);
  expect(context.getImageData(0, 0, 200, 200).data).toEqual(decoded);
  expect(sample.packed.some((byte) => byte !== 0xff)).toBe(true);
  expect(sample.packed.some((byte) => byte === 0xff)).toBe(true);
});

test('English and Arabic have different packed images', () => {
  expect(renderTagSample('en').packed).not.toEqual(renderTagSample('ar').packed);
});
