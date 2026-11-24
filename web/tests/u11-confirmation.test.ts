import { expect, test, vi } from 'vitest';
import seed from '../../supabase/seed/fake-abu-khalid-medicines.json';
import riskSeed from '../../supabase/seed/fake-risk-answers.json';
import { parseMedicineId } from '../lib/contracts';
import { drugCatalog, type Drug } from '../lib/contracts/drugs';
import { draftPlan, fixtureFastingWindow, riskScore } from '../lib/engine';
import { caseDraft } from '../lib/intake/assessment';
import { scanIntake } from '../lib/intake/model';
import * as reading from '../lib/reading';
import type { ReadBoxResponse } from '../lib/reading/box-reading-response';
import { matchEvidence } from '../lib/reading/match-box';
import { openScan, photoHash, sealScan, type ScanEvidence } from '../lib/reading/scan-receipt';

vi.mock('server-only', () => ({}));

const base = drugCatalog.drugs[0];
const other = drugCatalog.drugs[1];
const strength = { amount: 123, unit: 'test-unit' };
const source = 'Synthetic comparison data';
const product: Drug = {
  ...base,
  brand: { value: 'Sample Brand', source },
  activeIngredient: { value: 'Sample Ingredient', status: 'verified', source },
  strength: { value: strength, source },
  form: { value: 'tablet', source },
  releaseType: { value: 'immediate', status: 'verified', source },
};
const catalog = { drugs: [product, other] };
const field = (value: string, confidence = 0.99) => ({ value, confidence });
const fields = {
  brand: field('sample-brand'), activeIngredient: field('sample ingredient'),
  strength: field('123 test-unit'), form: field('tablet'),
};
const read = (changes: Partial<typeof fields> = {}): ReadBoxResponse => ({
  kind: 'read', fake: false, fields: { ...fields, ...changes },
});
const unreadable: ReadBoxResponse = { kind: 'unreadable', fake: false, reason: 'model-reported-unreadable' };

test.each([
  ['barcode and AI agree', base.gtin.value, read(), 'matched'],
  ['different product', other.gtin.value, read(), 'unconfirmed'],
  ['same brand, different strength', base.gtin.value, read({ strength: field('321 test-unit') }), 'unconfirmed'],
  ['same brand, different release', base.gtin.value, read({ form: field('extended-release tablet') }), 'unconfirmed'],
  ['barcode only', base.gtin.value, unreadable, 'matched'],
  ['AI only and high confidence', null, read(), 'matched'],
  ['AI only and low confidence', null, read({ form: field('tablet', 0.84) }), 'unconfirmed'],
  ['low confidence with a barcode', base.gtin.value, read({ brand: field('sample brand', 0.84) }), 'unconfirmed'],
  ['another release suffix', base.gtin.value, read({ brand: field('sample brand DR') }), 'unconfirmed'],
  ['fuzzy spelling with the other fields exact', null, read({ brand: field('sample bramd') }), 'matched'],
  ['unreadable', null, unreadable, 'unconfirmed'],
] as const)('%s', (_name, barcode, ai, expected) => {
  expect(reading.evaluateBox(barcode, ai, catalog)).toMatchObject(
    expected === 'matched' ? { kind: expected, productId: product.id } : { kind: expected },
  );
});

test('readBox sends the photo for cross-checking', async () => {
  const send = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(Response.json({
    kind: 'matched', productId: product.id, receipt: 'signed-test-receipt',
  }));
  try {
    await expect(reading.readBox(new Blob(['photo']), base.gtin.value)).resolves.toMatchObject({
      kind: 'matched', productId: product.id,
    });
    expect(send).toHaveBeenCalledOnce();
  } finally {
    send.mockRestore();
  }
});

test('draftPlan leaves the medicine unscheduled without a confirmation row', () => {
  const medicine = seed.medicines.find(({ productId }) => productId === 'metformin')!;
  const missing = { value: null, reason: 'Unavailable in this fixture' } as const;
  const id = parseMedicineId(medicine.id);
  const draft = draftPlan({ fake: true }, [{
    id, productId: medicine.productId, strength: medicine.strength,
    activeIngredient: missing, form: missing, photo: missing, matchConfidence: missing, tagId: missing,
    frequency: { timesPerDay: medicine.timesPerDay, source: 'patient-entered' },
  }], fixtureFastingWindow(), { confirmations: [], risk: riskScore(riskSeed.answers), fastAnyway: true });
  expect(draft.lines).toEqual([{
    kind: 'unscheduled', medicineId: id, reason: 'not-confirmed', slot: null, dose: null, labels: null,
  }]);
});

test('the browser barcode can rule out a match but needs corroboration on its own', () => {
  const evidence: ScanEvidence = {
    patientId: seed.medicines[0].id, photoHash: 'synthetic-photo-hash',
    barcode: null, browserBarcode: base.gtin.value, codeConflict: false, ai: unreadable, partial: null,
  };
  expect(matchEvidence(evidence)).toEqual({ kind: 'unconfirmed', reason: 'unreadable' });
  expect(matchEvidence({ ...evidence, browserBarcode: other.gtin.value, ai: read() }, catalog))
    .toEqual({ kind: 'unconfirmed', reason: 'readings-disagree' });
  expect(matchEvidence({ ...evidence, barcode: base.gtin.value, partial: fields }))
    .toEqual({ kind: 'unconfirmed', reason: 'low-confidence' });
});

test('only the originating patient can open the authenticated scan evidence', () => {
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'test-only-scan-receipt-key');
  try {
    const evidence: ScanEvidence = {
      patientId: seed.medicines[0].id, photoHash: photoHash(new Uint8Array([1, 2, 3])),
      barcode: base.gtin.value, browserBarcode: null, codeConflict: false, ai: unreadable, partial: null,
    };
    const receipt = sealScan(evidence);
    expect(openScan(receipt, evidence.patientId)).toEqual(evidence);
    expect(openScan(receipt, seed.medicines[1].id)).toBeNull();
    expect(openScan((receipt[0] === 'A' ? 'B' : 'A') + receipt.slice(1), evidence.patientId)).toBeNull();
  } finally {
    vi.unstubAllEnvs();
  }
});

test('case intake preserves provisional patient-entered frequency and leaves a missing one unscheduled', () => {
  const fixture = seed.medicines.find(({ productId }) => productId === 'metformin')!;
  const makeIntake = (frequency: number | null) => scanIntake.parse({
    id: fixture.id, submitted: false, selections: [{
      id: fixture.id, productId: fixture.productId, strengthEntered: true,
      medicine: {
        active_ingredient: null, strength: null, form: null, times_per_day: frequency,
        frequency_source: frequency === null ? null : 'patient-entered',
        photo_path: null, match_confidence: null, missing_reasons: {},
      },
      confirmation: { productId: fixture.productId, confirmedAt: '2026-11-24T10:00:00Z' },
    }],
  });
  const window = fixtureFastingWindow();
  const risk = riskScore(riskSeed.answers);
  const provisional = caseDraft(makeIntake(fixture.timesPerDay), window, risk, true, true);
  expect(provisional.lines).toMatchObject([
    { kind: 'scheduled', slot: 'iftar', frequencySource: 'patient-entered' },
    { kind: 'scheduled', slot: 'suhoor', frequencySource: 'patient-entered' },
  ]);
  expect(caseDraft(makeIntake(null), window, risk, true, true).lines).toEqual([
    { kind: 'unscheduled', medicineId: fixture.id, slot: null, dose: null, labels: null, reason: 'no-frequency' },
  ]);
});
