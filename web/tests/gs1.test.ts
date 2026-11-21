import { expect, test } from 'vitest';
import { hasValidCheckDigit, parseGtin } from '../lib/contracts/gtin';
import { parseCodeText, parseElementString } from '../lib/reading/gs1';

// Every code below is GS1's own example data, copied from GS1's test suites:
// gs1-syntax-dictionary src/lint_csum.c (check digits), and gs1-syntax-engine
// src/c-lib/scandata.c and src/c-lib/dl.c (scan data and Digital Link URIs).
// docs/verified-facts.md records both repositories and their commits.
const GS = '\x1d';

test('checks a GS1 check digit the way GS1 lint_csum does', () => {
  for (const good of ['02345673', '416000336108', '1234567890128', '12345678901231']) {
    expect(hasValidCheckDigit(good)).toBe(true);
  }
  for (const bad of ['12345673', '416000336109', '1234567890129', '12345678901232', '', '1234567 90128']) {
    expect(hasValidCheckDigit(bad)).toBe(false);
  }
});

test('pads a GTIN-8, GTIN-12, or GTIN-13 to GTIN-14 with leading zeros', () => {
  expect(parseGtin('2112345678900')).toBe('02112345678900');
  expect(parseGtin('416000336108')).toBe('00416000336108');
  expect(parseGtin('02345673')).toBe('00000002345673');
  expect(parseGtin('09520123456788')).toBe('09520123456788');
  expect(parseGtin('416000336109')).toBeNull();
  expect(parseGtin('123456789')).toBeNull();
});

test('parses a GS1 string with a GTIN and an expiry, and returns the GTIN', () => {
  // dl.c: "Specification sorts (17) before (10) and (21)", "^01095201234567881718042610ABC1^2112345".
  const raw = ']d2' + '0109520123456788' + '17180426' + '10ABC1' + GS + '2112345';
  expect(parseCodeText(raw, 'data_matrix')).toEqual({
    kind: 'code', gtin: '09520123456788', format: 'data_matrix', raw,
  });
  const elements = parseElementString('0109520123456788' + '17180426' + '10ABC1' + GS + '2112345');
  expect(elements).toEqual({
    kind: 'elements',
    values: { '01': '09520123456788', '17': '180426', '10': 'ABC1', '21': '12345' },
  });
});

test('reads GS1 data with each scanner prefix, with a leading FNC1, and with none as ZXing gives it', () => {
  const data = '011231231231233310ABC123' + GS + '99TESTING';
  for (const [raw, format] of [
    [']d2' + data, 'data_matrix'],
    [']Q3' + data, 'qr_code'],
    [']C1' + data, 'code_128'],
    [GS + data, 'data_matrix'],
    [']d2' + data + GS, 'data_matrix'],
    [data, 'qr_code'],
  ] as const) {
    expect(parseCodeText(raw, format)).toMatchObject({ kind: 'code', gtin: '12312312312333' });
  }
});

test('reads an EAN-13, a UPC-A, and an EAN-8 as a GTIN-14', () => {
  expect(parseCodeText('2112345678900', 'ean_13')).toMatchObject({ gtin: '02112345678900' });
  expect(parseCodeText(']E02112345678900', 'ean_13')).toMatchObject({ gtin: '02112345678900' });
  expect(parseCodeText('416000336108', 'upc_a')).toMatchObject({ gtin: '00416000336108' });
  expect(parseCodeText('02345673', 'ean_8')).toMatchObject({ gtin: '00000002345673' });
  expect(parseCodeText('416000336109', 'upc_a')).toEqual({ kind: 'no-code', reason: 'bad-check-digit' });
  expect(parseCodeText('41600033610', 'upc_a')).toEqual({ kind: 'no-code', reason: 'malformed' });
});

test('reads the GTIN from a GS1 Digital Link in a QR code', () => {
  const uri = 'https://id.gs1.org/01/09520123456788/10/ABC1/21/12345?17=180426';
  expect(parseCodeText(uri, 'qr_code')).toMatchObject({ kind: 'code', gtin: '09520123456788' });
  expect(parseCodeText('https://a/stem/01/12312312312333', 'qr_code'))
    .toMatchObject({ gtin: '12312312312333' });
  // dl.c: a zero-suppressed GTIN in a Digital Link is "AI_VALUE_IS_TOO_SHORT" by default.
  expect(parseCodeText('https://a/01/2112345678900', 'qr_code'))
    .toEqual({ kind: 'no-code', reason: 'malformed' });
  // Two GTIN keys, or a key name the parser does not know, go to the box reading and the pharmacist.
  expect(parseCodeText('https://a/01/12312312312333/01/09520123456788', 'qr_code'))
    .toEqual({ kind: 'no-code', reason: 'malformed' });
  expect(parseCodeText('https://a/gtin/12312312312333', 'qr_code'))
    .toEqual({ kind: 'no-code', reason: 'no-gtin' });
});

test('returns a typed "no code" for GS1 data that is wrong or has no GTIN', () => {
  expect(parseCodeText(']d2' + '0112312312312334', 'data_matrix'))
    .toEqual({ kind: 'no-code', reason: 'bad-check-digit' });
  expect(parseCodeText(']d2' + '011231231231233', 'data_matrix'))
    .toEqual({ kind: 'no-code', reason: 'malformed' });
  expect(parseCodeText(']d2' + '10ABC123', 'data_matrix'))
    .toEqual({ kind: 'no-code', reason: 'no-gtin' });
  expect(parseCodeText(']d2' + '0112312312312333' + '0109520123456788', 'data_matrix'))
    .toEqual({ kind: 'no-code', reason: 'conflicting-gtins' });
  expect(parseCodeText(']d1TESTING', 'data_matrix')).toEqual({ kind: 'no-code', reason: 'no-gtin' });
  expect(parseCodeText('TESTING', 'qr_code')).toEqual({ kind: 'no-code', reason: 'no-gtin' });
  expect(parseCodeText('', 'qr_code')).toEqual({ kind: 'no-code', reason: 'no-gtin' });
  // (17) is 6 digits, so letters there make the data malformed, and unmarked text is not GS1.
  expect(parseCodeText(']d2' + '0112312312312333' + '17ABCDEF', 'data_matrix'))
    .toEqual({ kind: 'no-code', reason: 'malformed' });
  expect(parseCodeText('0112312312312333' + '17ABCDEF', 'data_matrix'))
    .toEqual({ kind: 'no-code', reason: 'no-gtin' });
  // A variable-length value longer than its AI allows: (10) takes at most 20 characters.
  expect(parseCodeText(']d2' + '0112312312312333' + '10' + 'A'.repeat(21), 'data_matrix'))
    .toEqual({ kind: 'no-code', reason: 'malformed' });
});
