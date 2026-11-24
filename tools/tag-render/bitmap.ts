import panel from './panel.json' with { type: 'json' };

export { panel };

const pixelsPerByte = 8;
const bytesPerPixel = 4;
const pixelCount = panel.width * panel.height;
const byteCount = pixelCount / pixelsPerByte;

// The canvas is opaque grayscale. The reference display uses MSB first, zero for black.
export function packBitmap(pixels: Uint8ClampedArray): Uint8Array {
  if (pixels.length !== pixelCount * bytesPerPixel) throw new RangeError('Unexpected panel pixel count');
  const result = new Uint8Array(byteCount).fill(0xff);
  for (let pixel = 0; pixel < pixelCount; pixel++) {
    const byte = Math.floor(pixel / pixelsPerByte);
    const mask = 0x80 >> (pixel % pixelsPerByte);
    if (pixels[pixel * bytesPerPixel] < 128) result[byte] &= ~mask;
  }
  return result;
}

export function decodeBitmap(bitmap: Uint8Array): Uint8ClampedArray {
  if (bitmap.length !== byteCount) throw new RangeError('Unexpected packed bitmap length');
  const pixels = new Uint8ClampedArray(pixelCount * bytesPerPixel).fill(255);
  for (let byte = 0; byte < bitmap.length; byte++) {
    for (let bit = 0; bit < pixelsPerByte; bit++) {
      if ((bitmap[byte] & (0x80 >> bit)) !== 0) continue;
      const offset = (byte * pixelsPerByte + bit) * bytesPerPixel;
      pixels.fill(0, offset, offset + 3);
    }
  }
  return pixels;
}
