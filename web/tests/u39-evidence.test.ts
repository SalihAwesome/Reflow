import { readFile } from 'node:fs/promises';
import { expect, test, vi } from 'vitest';
import { drugCatalog, type Drug } from '../lib/contracts/drugs';
import { photoHash } from '../lib/reading/scan-receipt';
import { buildBoxEvidence } from '../scripts/evidence/boxes';
import { buildPlanEvidence } from '../scripts/evidence/plans';

vi.mock('server-only', () => ({}));

const evidenceFiles = new URL('../../docs/', import.meta.url);
const file = (path: string) => readFile(new URL(path, evidenceFiles), 'utf8');

test('the plan report and reviewer sheet match the engine output', async () => {
  const review: unknown = JSON.parse(await file('evidence/plan-review.json'));
  const result = buildPlanEvidence(review);
  expect(result.rows.length).toBeGreaterThan(12);
  expect(new Set(result.rows.map((row) => row.caseId)).size).toBe(12);
  expect(new Set(result.rows.map((row) => row.lineId)).size).toBe(result.rows.length);
  expect(result.report).toContain('[Raw plan sheet](../supabase/seed/evidence-plans.csv)');
  expect(await file('evidence-plans.md')).toBe(result.report);
  expect(await file('../supabase/seed/evidence-plans.csv')).toBe(result.sheet);
});

test('a signed review counts only reviewed rows and discloses every dangerous error', () => {
  const draft = buildPlanEvidence({ reviewer: null, reason: 'Pending review', lines: [] });
  expect(draft.report).toContain('Agreement rate | Pending');
  const [first, second] = draft.rows;
  const result = buildPlanEvidence({
    reviewer: 'Test reviewer',
    reason: null,
    lines: [
      { lineId: first.lineId, verdict: 'agree', dangerousError: null, note: null },
      { lineId: second.lineId, verdict: 'disagree', dangerousError: 'Test finding', note: 'Test disagreement' },
    ],
  });
  expect(result.report).toContain('Agreement rate | 1/2 (50.0%)');
  expect(result.report).toContain('Dangerous errors reported | 1');
  expect(result.report).toContain('Test finding');
  expect(result.report).toContain('Test disagreement');
  expect(() => buildPlanEvidence({
    reviewer: 'Test reviewer', reason: null,
    lines: [{ lineId: 'stale', verdict: 'agree', dangerousError: null, note: null }],
  })).toThrow(/stale/);
});

test('the box report and raw sheet match the saved reads without calling the model', async () => {
  const input: unknown = JSON.parse(await file('evidence/box-input.json'));
  const saved: unknown = JSON.parse(await file('evidence/box-reads.json'));
  const read = vi.fn();
  const result = await buildBoxEvidence(input, { read, saved });
  expect(read).not.toHaveBeenCalled();
  expect(result.report).toContain('[Raw box sheet](evidence/boxes.csv)');
  expect(await file('evidence-boxes.md')).toBe(result.report);
  expect(await file('evidence/boxes.csv')).toBe(result.sheet);
  const empty = await buildBoxEvidence({ reason: 'Pending physical photos', boxes: null }, { read });
  expect(empty.report).toContain('Barcode only | 0 | 0 | 0 | Pending');
});

test('each box is scored independently for barcode, AI and the U11 cross-check', async () => {
  const jpeg = await readFile(new URL('../../data/boxes/apo-gliclazide-mr.jpg', import.meta.url));
  const load = vi.fn(async () => jpeg);
  const read = vi.fn(async () => ({
    ai: { kind: 'unreadable' as const, fake: false as const, reason: 'model-reported-unreadable' as const },
    partial: null,
  }));
  const result = await buildBoxEvidence({ reason: null, boxes: [
    { id: 'wrong-suggestion', photo: 'fixture.jpg', expected: { productId: 'insulin-glargine', label: 'Test expected product', reason: null }, confirmation: null },
  ] }, { read, load });
  expect(read).toHaveBeenCalledExactlyOnceWith(jpeg);
  expect(result.report).toContain('Barcode only | 0 | 1 | 0 | 0/1 (0.0%)');
  expect(result.report).toContain('AI only | 0 | 0 | 1 | 0/1 (0.0%)');
  expect(result.report).toContain('Overall | 0 | 1 | 0 | 0/1 (0.0%)');
  expect(result.report).toContain('wrong-suggestion');
  expect(result.report).toContain('gliclazide-mr');
  expect(result.report).toContain('Confirmation pending | 1');

  const confirmation = {
    photoSha256: photoHash(jpeg),
    suggestedProductId: 'gliclazide-mr',
    caught: false,
    note: 'Test confirmation miss',
  };
  const tested = await buildBoxEvidence({ reason: null, boxes: [
    { id: 'wrong-suggestion', photo: 'fixture.jpg', expected: { productId: 'insulin-glargine', label: 'Test expected product', reason: null }, confirmation },
  ] }, { read, saved: result.reads });
  expect(read).toHaveBeenCalledExactlyOnceWith(jpeg);
  expect(tested.report).toContain('Wrong overall suggestions missed by confirmation | 1');
  expect(tested.report).toContain('Confirmation pending | 0');
  expect(tested.report).toContain('Test confirmation miss');
});

test('a conflicting AI identification blocks a correct barcode in the overall count', async () => {
  const jpeg = await readFile(new URL('../../data/boxes/apo-gliclazide-mr.jpg', import.meta.url));
  const [base] = drugCatalog.drugs;
  const source = 'Synthetic comparison data';
  const brand = 'Sample brand';
  const ingredient = 'Sample ingredient';
  const form = 'tablet';
  const strength = { amount: 123, unit: 'test-unit' };
  const product: Drug = {
    ...base,
    brand: { value: brand, source },
    activeIngredient: { value: ingredient, status: 'verified', source },
    strength: { value: strength, source },
    form: { value: form, source },
    releaseType: { value: 'immediate', status: 'verified', source },
  };
  const field = (value: string) => ({ value, confidence: 1 });
  const fields = {
    brand: field(brand),
    activeIngredient: field(ingredient),
    strength: field(`${strength.amount} ${strength.unit}`),
    form: field(form),
  };
  const result = await buildBoxEvidence({ reason: null, boxes: [
    { id: 'conflict', photo: 'fixture.jpg', expected: { productId: 'gliclazide-mr', label: 'Test expected product', reason: null }, confirmation: null },
  ] }, {
    read: async () => ({ ai: { kind: 'read', fake: false, fields }, partial: null }),
    load: async () => jpeg,
    catalog: { drugs: [product, ...drugCatalog.drugs.slice(1)] },
  });
  expect(result.report).toContain('Barcode only | 1 | 0 | 0 | 1/1 (100.0%)');
  expect(result.report).toContain('AI only | 0 | 1 | 0 | 0/1 (0.0%)');
  expect(result.report).toContain('Overall | 0 | 0 | 1 | 0/1 (0.0%)');
  expect(result.report).toContain('readings-disagree');
  expect(result.report).toContain('Confirmation pending | 0');
});
