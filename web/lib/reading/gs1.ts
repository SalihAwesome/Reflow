import table from '../../generated/shared/gs1-ai.json';
import { parseGtin } from '../contracts/gtin';
import type { Gtin } from '../contracts/gtin';

// U09: take the GTIN out of the text a barcode or QR code holds.
// The AI lengths come from shared/gs1-ai.json, built from GS1's Barcode Syntax Dictionary.

export type CodeFormat = 'data_matrix' | 'qr_code' | 'code_128' | 'ean_13' | 'ean_8' | 'upc_a';
export type NoCodeReason =
  | 'not-found'
  | 'image-unreadable'
  | 'no-gtin'
  | 'bad-check-digit'
  | 'malformed'
  | 'conflicting-gtins';
export type CodeResult =
  | { kind: 'code'; gtin: Gtin; format: CodeFormat; raw: string }
  | { kind: 'no-code'; reason: NoCodeReason };
export type ElementString =
  | { kind: 'elements'; values: Record<string, string> }
  | { kind: 'invalid'; reason: 'malformed' | 'conflicting-gtins' };

type AiSpec = { fnc1: boolean; numeric: boolean; min: number; max: number };
const ais: Readonly<Record<string, AiSpec>> = table.ais;

// FNC1 reaches software as the ASCII group separator, character 29.
const GS = '\x1d';
// Symbology identifiers that announce GS1 element strings: DataMatrix, QR Code,
// GS1-128, DotCode, and the composite or linear message.
const gs1Prefixes = [']d2', ']Q3', ']C1', ']J1', ']e0'];
const plainPrefixes = [']d1', ']Q1', ']J0'];
const linearLength: Partial<Record<CodeFormat, number>> = { ean_13: 13, upc_a: 12, ean_8: 8 };

const noCode = (reason: NoCodeReason): CodeResult => ({ kind: 'no-code', reason });

function findAi(data: string, at: number): string | null {
  for (const length of [2, 3, 4]) {
    const ai = data.slice(at, at + length);
    if (ai.length === length && Object.hasOwn(ais, ai)) return ai;
  }
  return null;
}

// Splits GS1 element strings. A predefined-length AI takes exactly its length.
// Every other AI runs to the next FNC1 or the end of the data.
export function parseElementString(data: string): ElementString {
  const values: Record<string, string> = {};
  let at = 0;
  while (data[at] === GS) at += 1;
  if (at === data.length) return { kind: 'invalid', reason: 'malformed' };
  while (at < data.length) {
    const ai = findAi(data, at);
    if (ai === null) return { kind: 'invalid', reason: 'malformed' };
    const spec = ais[ai];
    at += ai.length;
    let value: string;
    if (spec.fnc1) {
      const end = data.indexOf(GS, at);
      value = data.slice(at, end === -1 ? data.length : end);
      at = end === -1 ? data.length : end + 1;
    } else {
      value = data.slice(at, at + spec.max);
      at += spec.max;
      if (data[at] === GS) at += 1;
    }
    if (value.length < spec.min || value.length > spec.max || value.includes(GS)
      || (spec.numeric && !/^\d+$/.test(value))) {
      return { kind: 'invalid', reason: 'malformed' };
    }
    if (Object.hasOwn(values, ai) && values[ai] !== value) {
      return { kind: 'invalid', reason: ai === '01' ? 'conflicting-gtins' : 'malformed' };
    }
    values[ai] = value;
  }
  return { kind: 'elements', values };
}

function fromElements(data: string, format: CodeFormat, raw: string): CodeResult {
  const parsed = parseElementString(data);
  if (parsed.kind === 'invalid') return noCode(parsed.reason);
  const value = parsed.values['01'];
  if (value === undefined) return noCode('no-gtin');
  const gtin = parseGtin(value);
  return gtin ? { kind: 'code', gtin, format, raw } : noCode('bad-check-digit');
}

// A GS1 Digital Link carries the GTIN as the path segment after "01". Only a single,
// full 14-digit GTIN key is read here. Anything else goes to the box reading and the pharmacist.
function fromDigitalLink(text: string, format: CodeFormat): CodeResult {
  let segments: string[];
  try {
    segments = new URL(text).pathname.split('/').filter(Boolean).map(decodeURIComponent);
  } catch {
    return noCode('malformed');
  }
  const keys = segments.flatMap((segment, index) => (segment === '01' ? [index] : []));
  if (keys.length === 0) return noCode('no-gtin');
  const value = segments[keys[0] + 1];
  if (keys.length > 1 || value === undefined || !/^\d{14}$/.test(value)) return noCode('malformed');
  const gtin = parseGtin(value);
  return gtin ? { kind: 'code', gtin, format, raw: text } : noCode('bad-check-digit');
}

export function parseCodeText(raw: string, format: CodeFormat): CodeResult {
  const length = linearLength[format];
  if (length !== undefined) {
    const digits = raw.startsWith(']E') ? raw.slice(3) : raw;
    if (!new RegExp('^\\d{' + length + '}$').test(digits)) return noCode('malformed');
    const gtin = parseGtin(digits);
    return gtin ? { kind: 'code', gtin, format, raw } : noCode('bad-check-digit');
  }
  const gs1Prefix = gs1Prefixes.find((prefix) => raw.startsWith(prefix));
  if (gs1Prefix) return fromElements(raw.slice(gs1Prefix.length), format, raw);
  if (raw.startsWith(GS)) return fromElements(raw, format, raw);
  const plainPrefix = plainPrefixes.find((prefix) => raw.startsWith(prefix));
  const text = plainPrefix ? raw.slice(plainPrefix.length) : raw;
  if (/^https?:\/\//i.test(text)) return fromDigitalLink(text, format);
  // A reader may drop the leading FNC1, as ZXing does for GS1 DataMatrix and QR codes. Accept the text
  // as GS1 data only when all of it parses as element strings that start with a GTIN.
  if (!plainPrefix && text.startsWith('01')) {
    const result = fromElements(text, format, raw);
    if (result.kind === 'code' || result.reason !== 'malformed') return result;
  }
  return noCode('no-gtin');
}
