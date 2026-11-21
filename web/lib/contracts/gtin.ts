// U09: a GTIN in its 14-digit form, with a correct GS1 check digit.
// Only parseGtin builds one, so a Gtin value always carries both proofs.
export type Gtin = string & { readonly __brand: 'Gtin' };

// GS1 lint_csum: weigh the digits before the check digit 3, 1, 3, ... from right to left.
// The check digit makes the weighted sum a multiple of 10.
export function hasValidCheckDigit(digits: string): boolean {
  if (!/^\d+$/.test(digits)) return false;
  let sum = 0;
  let weight = 3;
  for (let at = digits.length - 2; at >= 0; at -= 1) {
    sum += weight * Number(digits[at]);
    weight = 4 - weight;
  }
  return (10 - (sum % 10)) % 10 === Number(digits[digits.length - 1]);
}

// GTIN-8, GTIN-12, and GTIN-13 take leading zeros up to 14 digits, as GS1's
// syntax engine does for AI (01). Returns null for any other length or a wrong check digit.
export function parseGtin(digits: string): Gtin | null {
  if (!/^(?:\d{8}|\d{12,14})$/.test(digits)) return null;
  const gtin = digits.padStart(14, '0');
  return hasValidCheckDigit(gtin) ? (gtin as Gtin) : null;
}
