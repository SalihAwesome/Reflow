import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

const evidencePath = new URL('../../docs/evidence-band.md', import.meta.url);

function evidenceSection(heading: string) {
  const evidence = readFileSync(evidencePath, 'utf8');
  const section = evidence.split(/^## /m).find((part) => part.startsWith(`${heading}\n`));
  expect(section).toBeDefined();
  const lines = section!.split('\n');
  return {
    rows: lines
      .filter((line) => /^\| \d/.test(line))
      .map((line) => line.split('|').slice(1, -1).map((cell) => cell.trim())),
    mean: lines.find((line) => line.startsWith('Mean absolute error')) ?? '',
  };
}

function checkReadings(heading: string, identifiers: string[], unit: string) {
  const { rows, mean } = evidenceSection(heading);
  expect(rows.map(([identifier]) => identifier)).toEqual(identifiers);

  const errors = [];
  for (const [identifier, band, reference, error, status] of rows) {
    if (status === 'not measured') {
      expect([band, reference, error], identifier).toEqual(['', '', '']);
      continue;
    }
    expect(status, identifier).toBe('measured');
    for (const value of [band, reference, error]) {
      expect(value, identifier).toMatch(/^\d+(\.\d+)?$/);
    }
    const absoluteError = Math.abs(Number(band) - Number(reference));
    expect(Number(error), identifier).toBeCloseTo(absoluteError, 2);
    errors.push(absoluteError);
  }

  if (errors.length === 0) {
    expect(mean).toBe('Mean absolute error is not available until readings are measured.');
    return;
  }
  const average = errors.reduce((sum, error) => sum + error, 0) / errors.length;
  expect(mean).toBe(`Mean absolute error is ${average.toFixed(2)} ${unit}.`);
}

describe('U37 band evidence', () => {
  test('lists the six rig speeds and checks errors against the reference readings', () => {
    checkReadings('Tremor frequency', ['3', '4', '6', '8', '10', '12'], 'Hz');
  });

  test('lists ten resting heart-rate trials and checks errors against the oximeter', () => {
    checkReadings('Resting heart rate', Array.from({ length: 10 }, (_, index) => String(index + 1)), 'bpm');
  });
});
