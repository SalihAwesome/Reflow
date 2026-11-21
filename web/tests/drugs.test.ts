import { drugCatalog, loadDrugs } from '../lib/contracts/drugs';
import { expect, test } from 'vitest';

const raw = () => structuredClone(drugCatalog) as unknown as {
  drugs: Record<string, unknown>[];
};
const withEntry = (index: number, change: (entry: Record<string, unknown>) => void) => {
  const input = raw();
  change(input.drugs[index]);
  return loadDrugs(input);
};
const indexOf = (id: string) => drugCatalog.drugs.findIndex((drug) => drug.id === id);

test('loads the five demo medicines, each with a verified ATC code and its source', () => {
  const demo = drugCatalog.drugs.filter((drug) => drug.demo);
  const codes = Object.fromEntries(demo.map((drug) => [drug.activeIngredient.value, drug.atc.code]));
  expect(codes).toEqual({
    'insulin glargine': 'A10AE04',
    gliclazide: 'A10BB09',
    metformin: 'A10BA02',
    bisoprolol: 'C07AB07',
    levodopa: 'N04BA01',
  });
  for (const drug of demo) {
    expect(drug.atc.status).toBe('verified');
    expect(drug.atc.source).toMatch(/^https:\/\/atcddd\.fhi\.no\/atc_ddd_index\/\?code=/);
    expect(drug.evidence).toBe(false);
  }
});

test('finds gliclazide MR as extended release with noSplit', () => {
  const gliclazide = drugCatalog.drugs[indexOf('gliclazide-mr')];
  expect(gliclazide.noSplit).toBe(true);
  expect(gliclazide.releaseType).toMatchObject({
    status: 'clinical-draft', value: 'extended', reviewer: null,
  });
});

test('rejects a strength with no unit', () => {
  const at = indexOf('metformin');
  const source = 'test fixture';
  expect(withEntry(at, (entry) => {
    entry.strength = { value: { amount: 500, unit: 'mg' }, source };
  }).success).toBe(true);
  expect(withEntry(at, (entry) => {
    entry.strength = { value: { amount: 500 }, source };
  }).success).toBe(false);
  expect(withEntry(at, (entry) => {
    entry.strength = { value: { amount: 500, unit: ' ' }, source };
  }).success).toBe(false);
  expect(withEntry(at, (entry) => {
    entry.strength = { value: '500', source };
  }).success).toBe(false);
});

test('requires noSplit on an extended-release entry and nowhere else', () => {
  expect(withEntry(indexOf('gliclazide-mr'), (entry) => {
    delete entry.noSplit;
  }).success).toBe(false);
  expect(withEntry(indexOf('bisoprolol'), (entry) => {
    entry.noSplit = true;
  }).success).toBe(false);
});

test('rejects a null with no reason, an unknown field, and a clinical draft with a reviewer', () => {
  const at = indexOf('insulin-glargine');
  expect(withEntry(at, (entry) => {
    entry.gtin = { value: null };
  }).success).toBe(false);
  expect(withEntry(at, (entry) => {
    entry.unknown = true;
  }).success).toBe(false);
  expect(withEntry(indexOf('gliclazide-mr'), (entry) => {
    entry.releaseType = { ...(entry.releaseType as object), reviewer: 'Someone' };
  }).success).toBe(false);
});

test('rejects a malformed ATC code, a malformed GTIN, and a repeated id', () => {
  expect(withEntry(0, (entry) => {
    entry.atc = { ...(entry.atc as object), code: 'A10AE4' };
  }).success).toBe(false);
  expect(withEntry(0, (entry) => {
    entry.gtin = { value: '12345', source: 'test fixture' };
  }).success).toBe(false);
  const input = raw();
  input.drugs.push(structuredClone(input.drugs[0]));
  expect(loadDrugs(input).success).toBe(false);
});
