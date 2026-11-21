import {
  BarcodeFormat,
  BinaryBitmap,
  ChecksumException,
  DataMatrixReader,
  DecodeHintType,
  FormatException,
  HybridBinarizer,
  MultiFormatOneDReader,
  NotFoundException,
  QRCodeReader,
  RGBLuminanceSource,
} from '@zxing/library';
import type { LuminanceSource, Result } from '@zxing/library';
import { drugCatalog } from '../contracts/drugs';
import type { Drug, DrugCatalog } from '../contracts/drugs';
import { parseGtin } from '../contracts/gtin';
import type { Gtin } from '../contracts/gtin';
import { parseCodeText } from './gs1';
import type { CodeFormat, CodeResult } from './gs1';

// U09: read a barcode or QR code from a box photo. Chrome's BarcodeDetector goes first,
// and @zxing/library reads the photo when the detector is missing or finds nothing.

export type { CodeFormat, CodeResult, NoCodeReason } from './gs1';
export type Pixels = { data: Uint8Array | Uint8ClampedArray; width: number; height: number };
export type GtinLookup =
  | { kind: 'match'; drug: Drug }
  | { kind: 'not-in-database'; gtin: Gtin };

// The Shape Detection API, as the WICG spec defines it. TypeScript's DOM types do not
// include it, and only some platforms ship it.
type DetectedBarcode = { rawValue: string; format: string };
type BarcodeDetectorInstance = { detect(image: Blob): Promise<DetectedBarcode[]> };
export type BarcodeDetectorClass = {
  getSupportedFormats(): Promise<string[]>;
  new (options: { formats: string[] }): BarcodeDetectorInstance;
};
export type ReadCodeEnvironment = {
  BarcodeDetector: BarcodeDetectorClass | undefined;
  rasterize: (image: Blob) => Promise<Pixels | null>;
};

// The spec's format names, in the order the parser handles them. UPC-E is left out:
// its GTIN needs an expansion this unit does not implement, so the box reading covers it.
const wantedFormats: readonly CodeFormat[] = ['data_matrix', 'qr_code', 'code_128', 'ean_13', 'ean_8', 'upc_a'];
const zxingFormats = new Map<BarcodeFormat, CodeFormat>([
  [BarcodeFormat.DATA_MATRIX, 'data_matrix'],
  [BarcodeFormat.QR_CODE, 'qr_code'],
  [BarcodeFormat.CODE_128, 'code_128'],
  [BarcodeFormat.EAN_13, 'ean_13'],
  [BarcodeFormat.EAN_8, 'ean_8'],
  [BarcodeFormat.UPC_A, 'upc_a'],
]);
const isWanted = (format: string): format is CodeFormat =>
  (wantedFormats as readonly string[]).includes(format);

// One photo may show two codes, such as an EAN-13 and a DataMatrix. They must agree.
function combine(results: CodeResult[]): CodeResult {
  const codes = results.filter((result) => result.kind === 'code');
  if (new Set(codes.map((code) => code.gtin)).size > 1) {
    return { kind: 'no-code', reason: 'conflicting-gtins' };
  }
  return codes[0] ?? results.find((result) => result.kind === 'no-code' && result.reason !== 'not-found')
    ?? { kind: 'no-code', reason: 'not-found' };
}

// ZXing's DataMatrix detector starts from the middle of the image and grows a rectangle
// outward (WhiteRectangleDetector), so it finds a DataMatrix only when the middle falls on
// the symbol. When the whole photo gives no code, decode square crops centred on a grid.
// A grid step of 1/12 of the shorter side puts a crop centre on any code at least that wide.
// Both numbers are tuning choices with no source. U39's 30 real boxes test them.
const gridSteps = 12;
const cropShare = 4;
// Below this many pixels a crop cannot hold a readable symbol, and ZXing refuses an empty crop.
const minimumCrop = 10;

// Each ZXing reader is called directly. MultiFormatReader in @zxing/library 0.23.0 calls
// console.warn for every reader that finds nothing, which the crop scan would repeat 100 times.
type Reader = { decode(image: BinaryBitmap, hints?: Map<DecodeHintType, unknown>): Result };
const hints = new Map<DecodeHintType, unknown>([
  [DecodeHintType.POSSIBLE_FORMATS, [...zxingFormats.keys()]],
  [DecodeHintType.TRY_HARDER, true],
  [DecodeHintType.ASSUME_GS1, true],
]);
const wholeReaders = (): Reader[] => [
  new DataMatrixReader(), new QRCodeReader(), new MultiFormatOneDReader(hints),
];

function decodeSource(readers: Reader[], source: LuminanceSource): CodeResult {
  const bitmap = new BinaryBitmap(new HybridBinarizer(source));
  for (const reader of readers) {
    let result: Result;
    try {
      result = reader.decode(bitmap, hints);
    } catch (error) {
      if (error instanceof NotFoundException || error instanceof ChecksumException
        || error instanceof FormatException) {
        continue;
      }
      throw error;
    }
    const format = zxingFormats.get(result.getBarcodeFormat());
    return format === undefined
      ? { kind: 'no-code', reason: 'not-found' }
      : parseCodeText(result.getText(), format);
  }
  return { kind: 'no-code', reason: 'not-found' };
}

export function decodePixels({ data, width, height }: Pixels): CodeResult {
  if (data.length !== width * height * 4) {
    throw new RangeError('decodePixels expects RGBA data of width * height * 4 bytes');
  }
  const rgb = new Int32Array(width * height);
  for (let pixel = 0; pixel < rgb.length; pixel += 1) {
    const at = pixel * 4;
    rgb[pixel] = (data[at] << 16) | (data[at + 1] << 8) | data[at + 2];
  }
  const whole = new RGBLuminanceSource(rgb, width, height);
  const first = decodeSource(wholeReaders(), whole);
  // A code with no GTIN, such as a web address, may sit beside a GS1 DataMatrix. Keep looking.
  if (first.kind === 'code') return first;
  // QR codes and linear codes are found anywhere in the photo, so only DataMatrix needs the crops.
  const readers = [new DataMatrixReader()];
  const side = Math.min(width, height);
  const step = side / gridSteps;
  const crop = Math.floor(side / cropShare);
  const results: CodeResult[] = first.reason === 'not-found' ? [] : [first];
  if (crop < minimumCrop) return combine(results);
  for (let y = step; y < height; y += step) {
    for (let x = step; x < width; x += step) {
      const left = Math.min(Math.max(Math.round(x - crop / 2), 0), width - crop);
      const top = Math.min(Math.max(Math.round(y - crop / 2), 0), height - crop);
      const result = decodeSource(readers, whole.crop(left, top, crop, crop));
      if (!(result.kind === 'no-code' && result.reason === 'not-found')) results.push(result);
    }
  }
  return combine(results);
}

async function detectInBrowser(image: Blob, Detector: BarcodeDetectorClass): Promise<CodeResult | null> {
  let found: DetectedBarcode[];
  try {
    const supported = await Detector.getSupportedFormats();
    const formats = wantedFormats.filter((format) => supported.includes(format));
    if (formats.length === 0) return null;
    found = await new Detector({ formats }).detect(image);
  } catch (error) {
    // The platform may refuse the image or the formats. ZXing still reads the photo.
    if (error instanceof DOMException || error instanceof TypeError) return null;
    throw error;
  }
  return combine(found.flatMap((code) => (
    isWanted(code.format) ? [parseCodeText(code.rawValue, code.format)] : []
  )));
}

async function rasterizeInBrowser(image: Blob): Promise<Pixels | null> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(image);
  } catch (error) {
    if (error instanceof DOMException) return null;
    throw error;
  }
  const { width, height } = bitmap;
  const canvas = typeof OffscreenCanvas === 'undefined'
    ? Object.assign(document.createElement('canvas'), { width, height })
    : new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d') as
    | CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
  if (!context) {
    bitmap.close();
    return null;
  }
  context.drawImage(bitmap, 0, 0);
  bitmap.close();
  return context.getImageData(0, 0, width, height);
}

const browserEnvironment = (): ReadCodeEnvironment => ({
  BarcodeDetector: (globalThis as { BarcodeDetector?: BarcodeDetectorClass }).BarcodeDetector,
  rasterize: rasterizeInBrowser,
});

export async function readCode(
  image: Blob,
  environment: ReadCodeEnvironment = browserEnvironment(),
): Promise<CodeResult> {
  const detected = environment.BarcodeDetector
    ? await detectInBrowser(image, environment.BarcodeDetector)
    : null;
  // Two codes that disagree stand. Any other miss goes to ZXing, which may read a format
  // the platform does not support. If ZXing finds nothing, the detector's reason stands.
  if (detected?.kind === 'code') return detected;
  if (detected?.kind === 'no-code' && detected.reason === 'conflicting-gtins') return detected;
  const pixels = await environment.rasterize(image);
  const fallback: CodeResult = pixels
    ? decodePixels(pixels)
    : { kind: 'no-code', reason: 'image-unreadable' };
  if (fallback.kind === 'no-code' && detected && detected.reason !== 'not-found'
    && (fallback.reason === 'not-found' || fallback.reason === 'image-unreadable')) {
    return detected;
  }
  return fallback;
}

export function lookupGtin(gtin: Gtin, catalog: DrugCatalog = drugCatalog): GtinLookup {
  const drug = catalog.drugs.find((entry) => (
    entry.gtin.value !== null && parseGtin(entry.gtin.value) === gtin
  ));
  return drug ? { kind: 'match', drug } : { kind: 'not-in-database', gtin };
}
