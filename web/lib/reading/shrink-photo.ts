import { boxReadingConfig } from './box-reading-config';

export type Size = { width: number; height: number };

// D12: shrink to the configured width, keep the aspect ratio, never enlarge.
export function shrunkSize(width: number, height: number, maxWidth: number): Size {
  if (!(width > 0 && height > 0 && maxWidth > 0)) throw new RangeError('Image size must be positive.');
  if (width <= maxWidth) return { width, height };
  return { width: maxWidth, height: Math.max(1, Math.round((height * maxWidth) / width)) };
}

// Browser only. Re-encoding through a canvas also drops the photo's EXIF data, such as its location.
export async function shrinkPhoto(photo: Blob): Promise<Blob> {
  const { maxWidthPx, mimeType, jpegQuality } = boxReadingConfig.photo.value;
  const bitmap = await createImageBitmap(photo, { imageOrientation: 'from-image' });
  try {
    const { width, height } = shrunkSize(bitmap.width, bitmap.height, maxWidthPx);
    const canvas = new OffscreenCanvas(width, height);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('No 2D canvas context.');
    context.drawImage(bitmap, 0, 0, width, height);
    return await canvas.convertToBlob({ type: mimeType, quality: jpegQuality });
  } finally {
    bitmap.close();
  }
}
