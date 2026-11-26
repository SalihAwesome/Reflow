import { topics, loadSlots } from '../lib/contracts';
import type { DoseLog, Medicine } from '../lib/contracts/model';
import { draftPlan, fixtureFastingWindow, riskScore } from '../lib/engine';
import riskAnswers from '../../supabase/seed/fake-risk-answers.json';
import { readBox } from '../lib/reading';
import { expect, expectTypeOf, test } from 'vitest';

test('loads the remaining shared files and preserves their declared defaults', () => {
  expect(Object.keys(topics)).toEqual(['slots', 'labels', 'events', 'band', 'notifications']);
  expect(topics.slots).toMatchObject({
    ids: ['suhoor', 'iftar', 'night'],
    suhoorFallbackMinutes: { status: 'default', value: 45 },
    nightOffsetMinutes: { status: 'default', value: 180 },
    ordinaryDueMinutes: { status: 'default', value: 120 },
  });
  expect(topics.labels.ids).toEqual(['move', 'adjust', 'prescriber', 'not-advised']);
  expect(topics.events.levels.value).toMatchObject({
    sos: 'red', fall: 'red', seizure: 'red', glucoseOutOfRange: 'red', breakFastOutOfRange: 'red',
    lowSugarWarning: 'amber', heartRateTooLow: 'amber', wearingOff: 'amber', missedDose: 'amber',
    breakFastNoReading: 'amber', lateDose: 'green',
  });
  expect(Object.entries(topics.events.levels.value).filter(([, level]) => level === 'green'))
    .toEqual([['lateDose', 'green']]);
  expect(topics.band.summaryMinutes).toEqual({ status: 'default', value: 1 });
  expect(topics.band.classModes.value.antiepileptic).toEqual(['seizure', 'shortSleep']);
  expect(topics.notifications.delivery).toEqual({
    status: 'default', value: { urgency: 'high', ttlSeconds: 600 },
  });
});

test('limits dose log provenance to the patient', () => {
  expectTypeOf<DoseLog['source']>().toEqualTypeOf<'patient'>();
});

test('medicines carry no hardware binding', () => {
  expectTypeOf<Extract<keyof Medicine, 'tagId'>>().toEqualTypeOf<never>();
});

test('rejects unknown fields even inside a default', () => {
  expect(loadSlots({ ...topics.slots, unknown: true }).success).toBe(false);
  expect(loadSlots({
    ...topics.slots,
    ordinaryDueMinutes: { ...topics.slots.ordinaryDueMinutes, unknown: true },
  }).success).toBe(false);
});

test('rejects a default without its status', () => {
  expect(loadSlots({ ...topics.slots, suhoorFallbackMinutes: { value: 45 } }).success).toBe(false);
});

test('rejects an empty box photo, and the real draft engine marks a real patient\'s plan', async () => {
  const reading = await readBox(new Blob(), null);
  const window = fixtureFastingWindow();
  const patient = {
    id: 'synthetic-patient',
    language: 'en',
    city: 'Doha',
    conditions: [],
    ageYears: { value: null, reason: 'synthetic fixture' },
    weightKg: { value: null, reason: 'synthetic fixture' },
    caregiverId: { value: null, reason: 'synthetic fixture' },
    consents: [],
    fake: true,
  } as const;
  // U15 replaced the draft stub. A real patient now gets a draft too, and checkPlan
  // blocks approval of any line from an unsigned rule (tests/plan-engine.test.ts).
  const context = { confirmations: [], risk: riskScore(riskAnswers.answers), fastAnyway: false };
  const draft = draftPlan(patient, [], window, context);
  expect(reading).toEqual({ kind: 'unreadable', reason: 'empty-photo' });
  expect(window).toMatchObject({ fake: true, status: 'default' });
  expect(draft).toMatchObject({ fake: true, status: 'draft', lines: [] });
  expect(draftPlan(patient, [], window, context)).toEqual(draft);
  expect(draftPlan({ ...patient, fake: false }, [], window, context)).toMatchObject({ fake: false, lines: [] });
});
