import { drugCatalog, type Drug, type DrugCatalog } from '../contracts/drugs';
import { parseGtin } from '../contracts/gtin';
import { lookupGtin } from './barcode';
import { boxReadingConfig } from './box-reading-config';
import type { ReadBoxResponse } from './box-reading-response';
import type { ScanEvidence } from './scan-receipt';

type Fields = Extract<ReadBoxResponse, { kind: 'read' }>['fields'];
export type MatchReason = 'code-conflict' | 'unknown-code' | 'low-confidence' | 'readings-disagree' | 'no-unique-match' | 'unreadable';
export type BoxMatch =
  | { kind: 'matched'; productId: string; confidence: number | null }
  | { kind: 'unconfirmed'; reason: MatchReason };

function nameParts(value: string) {
  return value.normalize('NFC').toLocaleLowerCase('en-US').split(/[\p{P}\p{Z}\s]+/gu).filter(Boolean);
}

function similarity(left: string, right: string) {
  const leftParts = nameParts(left);
  const rightParts = nameParts(right);
  const leftKey = leftParts.join('');
  const rightKey = rightParts.join('');
  const a = Array.from(leftKey);
  const b = Array.from(rightKey);
  const length = Math.max(a.length, b.length);
  if (length === 0 || length > 256) return 0;
  if (leftKey === rightKey) return 1;
  // Fuzzy spelling must preserve the shape of the brand, including qualifiers.
  // An extra suffix can identify a different product even without a space.
  if (leftParts.length !== rightParts.length || leftParts.some(
    (part, index) => Array.from(part).length !== Array.from(rightParts[index]).length,
  )) return 0;
  let row = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (const [i, letter] of a.entries()) {
    const next = [i + 1];
    for (const [j, other] of b.entries()) {
      next.push(Math.min(row[j + 1] + 1, next[j] + 1, row[j] + Number(letter !== other)));
    }
    row = next;
  }
  return 1 - row[b.length] / length;
}

// Preserve decimal points, unit case and ingredient/form boundaries.
const strengthKey = (value: string) => value.normalize('NFC').replace(/\s+/gu, '');
const textKey = (value: string) => value.normalize('NFC').toLocaleLowerCase('en-US').trim().replace(/\s+/gu, ' ');
const extended = /\b(?:(?:extended|prolonged|sustained)[ -]release|er|xr|sr)\b/iu;
const immediate = /\b(?:immediate[ -]release|ir)\b/iu;
const modified = /\b(?:modified[ -]release|mr)\b/iu;
const delayed = /\b(?:delayed[ -]release|dr)\b/iu;
const hiddenText = /\p{Cf}/u;

export function matchesDemoSelection(drug: Drug, fake: boolean) {
  return fake && drug.demo && (drug.gtin.value !== null || (
    drug.brand.value !== null && drug.strength.value !== null && drug.form.value !== null
  ));
}

function agrees(fields: Fields, drug: Drug) {
  const { brand, strength, form, activeIngredient, releaseType } = drug;
  if (!brand.value || !strength.value || !form.value || !activeIngredient.value) return false;
  const releaseText = fields.form.value + ' ' + fields.brand.value;
  const catalogLabel = form.value + ' ' + brand.value;
  const hasExtended = extended.test(releaseText);
  const hasModified = modified.test(releaseText);
  const hasImmediate = immediate.test(releaseText);
  if (delayed.test(releaseText) || (hasImmediate && (hasExtended || hasModified))) return false;
  if (releaseType.value === 'extended') {
    // A generic MR label can refer to several release mechanisms. Require its
    // explicit counterpart in this exact catalog product before matching it.
    if (!hasExtended && !(hasModified && modified.test(catalogLabel))) return false;
  } else if (hasExtended || hasModified || (hasImmediate && releaseType.value === null)) {
    return false;
  }
  return similarity(fields.brand.value, brand.value) >= boxReadingConfig.match.value.nameSimilarity
    && textKey(fields.activeIngredient.value) === textKey(activeIngredient.value)
    && strengthKey(fields.strength.value) === strengthKey(`${strength.value.amount} ${strength.value.unit}`)
    && textKey(fields.form.value) === textKey(form.value);
}

export function evaluateBox(
  barcode: string | null,
  ai: ReadBoxResponse | null,
  catalog: DrugCatalog = drugCatalog,
  codeConflict = false,
): BoxMatch {
  if (codeConflict) return { kind: 'unconfirmed', reason: 'code-conflict' };
  const gtin = barcode === null ? null : parseGtin(barcode);
  const lookup = gtin && lookupGtin(gtin, catalog);
  if (barcode !== null && lookup?.kind !== 'match') return { kind: 'unconfirmed', reason: 'unknown-code' };
  if (ai?.kind !== 'read') {
    if (ai?.reason === 'field-unreadable') return { kind: 'unconfirmed', reason: 'low-confidence' };
    return lookup?.kind === 'match'
      ? { kind: 'matched', productId: lookup.drug.id, confidence: null }
      : { kind: 'unconfirmed', reason: 'unreadable' };
  }
  const fields = Object.values(ai.fields);
  const confidence = Math.min(...fields.map((field) => field.confidence));
  if (confidence < boxReadingConfig.match.value.fieldConfidence || fields.some((field) => hiddenText.test(field.value))) {
    return { kind: 'unconfirmed', reason: 'low-confidence' };
  }
  const matches = catalog.drugs.filter((drug) => agrees(ai.fields, drug));
  if (matches.length === 0 && lookup?.kind === 'match') return { kind: 'unconfirmed', reason: 'readings-disagree' };
  if (matches.length !== 1) return { kind: 'unconfirmed', reason: 'no-unique-match' };
  if (lookup?.kind === 'match' && lookup.drug.id !== matches[0].id) {
    return { kind: 'unconfirmed', reason: 'readings-disagree' };
  }
  return { kind: 'matched', productId: matches[0].id, confidence };
}

export function matchEvidence(evidence: ScanEvidence, catalog: DrugCatalog = drugCatalog) {
  const ai = 'kind' in evidence.ai ? evidence.ai : null;
  const partial = evidence.partial && Object.values(evidence.partial).some(({ value }) => value?.trim());
  const reading = ai?.kind === 'unreadable' && partial ? { ...ai, reason: 'field-unreadable' as const } : ai;
  const barcode = evidence.barcode ?? (reading?.kind === 'read' ? evidence.browserBarcode : null);
  return evaluateBox(barcode, reading, catalog, evidence.codeConflict);
}
