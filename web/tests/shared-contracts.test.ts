import { topics, loadSlots } from '../lib/contracts';
import { parsePickup, parseTagPoll } from '../lib/contracts/tag';
import { draftPlan, fixtureFastingWindow, riskScore } from '../lib/engine';
import riskAnswers from '../../supabase/seed/fake-risk-answers.json';
import { readBox } from '../lib/reading';
import { expect, test } from 'vitest';

test('loads all six shared files and preserves their declared defaults', () => {
  expect(topics.slots).toMatchObject({
    ids: ['suhoor', 'iftar', 'night'],
    suhoorFallbackMinutes: { status: 'default', value: 45 },
    nightOffsetMinutes: { status: 'default', value: 180 },
    ordinaryDueMinutes: { status: 'default', value: 120 },
  });
  expect(topics.labels.ids).toEqual(['move', 'adjust', 'prescriber', 'not-advised']);
  expect(topics.events.levels.value).toMatchObject({ sos: 'red', missedDose: 'amber', wrongBoxPickup: 'green' });
  expect(topics.band.summaryMinutes).toEqual({ status: 'default', value: 1 });
  expect(topics.band.classModes.value.antiepileptic).toEqual(['seizure', 'shortSleep']);
  expect(topics.notifications.delivery).toEqual({
    status: 'default', value: { urgency: 'high', ttlSeconds: 600 },
  });
  expect(topics.tag.pollSeconds).toEqual({ status: 'default', value: 5 });
});

test('rejects unknown fields even inside a default', () => {
  expect(loadSlots({ ...topics.slots, unknown: true }).success).toBe(false);
  expect(loadSlots({
    ...topics.slots,
    ordinaryDueMinutes: { ...topics.slots.ordinaryDueMinutes, unknown: true },
  }).success).toBe(false);
});

test('rejects a default without its status and a null without its reason', () => {
  expect(loadSlots({ ...topics.slots, suhoorFallbackMinutes: { value: 45 } }).success).toBe(false);
  expect(parsePickup({
    eventId: '00000000-0000-4000-8000-000000000001',
    occurredAt: '2027-02-10T00:00:00Z',
    planVersion: { value: null },
  }).success).toBe(false);
  expect(parsePickup({
    eventId: '00000000-0000-4000-8000-000000000001',
    occurredAt: '2027-02-10T00:00:00Z',
    planVersion: { value: null, reason: 'no-active-plan' },
  }).success).toBe(true);
});

test('serves deterministic synthetic stubs, and the real draft engine marks a real patient\'s plan', async () => {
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
  expect(reading).toMatchObject({ fake: true, kind: 'unreadable' });
  expect(window).toMatchObject({ fake: true, status: 'default' });
  expect(draft).toMatchObject({ fake: true, status: 'draft', lines: [] });
  expect(draftPlan(patient, [], window, context)).toEqual(draft);
  expect(draftPlan({ ...patient, fake: false }, [], window, context)).toMatchObject({ fake: false, lines: [] });
});

test('accepts an active poll and rejects a dose outside its due window', () => {
  const id = '00000000-0000-4000-8000-000000000001';
  const slot = {
    doseId: id,
    slot: 'iftar',
    scheduledAt: '2027-02-10T12:00:00Z',
    dueFrom: '2027-02-10T12:00:00Z',
    dueUntil: '2027-02-10T14:00:00Z',
  };
  const poll = {
    status: 'active',
    planVersion: { value: id },
    slots: [slot],
    image: { kind: 'cached', etag: 'fixture-image' },
    serverTime: '2027-02-10T12:00:00Z',
    demoOffsetMs: 0,
  };
  expect(parseTagPoll(poll).success).toBe(true);
  expect(parseTagPoll({ ...poll, slots: [{ ...slot, scheduledAt: slot.dueUntil }] }).success)
    .toBe(false);
});
