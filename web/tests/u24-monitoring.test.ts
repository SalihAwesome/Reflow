import { expect, test } from 'vitest';
import { topics, type EventType } from '../lib/contracts';
import { demoDay } from '../lib/clock/handlers';
import { fastingWindow } from '../lib/engine/fasting-window';
import { alertTime } from '../lib/monitoring/copy';
import { alertRouting, monitorLight, closedDoseWindows } from '../lib/monitoring/policy';
import type { PatientPlan } from '../lib/patient-plan/model';

const types = Object.keys(topics.events.levels.value) as EventType[];
const id = '24000000-0000-4000-8000-000000000001';
const plan: PatientPlan = {
  id, version: 1, pharmacist: 'Fixture', lines: [
    { id, kind: 'scheduled', medicineId: id, name: 'Fixture', photo: false, quantity: 1, unit: 'tablet', slot: 'iftar', timing: null },
  ],
};

test.each(types)('%s uses D10 and reaches the patient, caregiver and the correct pharmacist route', (type) => {
  const level = topics.events.levels.value[type];
  expect(alertRouting(type)).toEqual({ level, immediate: level === 'red'
    ? ['patient', 'caregiver', 'pharmacist'] : ['patient', 'caregiver'],
  summary: level === 'red' ? [] : ['pharmacist'] });
  expect(monitorLight([{ level, status: 'open' }])).toBe(level);
});

test('acknowledgement keeps red open and only closure lets amber take priority', () => {
  const red = { level: 'red', status: 'open', acknowledged: true } as const;
  const amber = { level: 'amber', status: 'open' } as const;
  expect(monitorLight([amber, red])).toBe('red');
  expect(monitorLight([amber, { ...red, status: 'closed' }])).toBe('amber');
});

test('a dose window becomes eligible once at the D3 deadline', async () => {
  const at = Date.parse(fastingWindow('Doha', demoDay.date).maghrib);
  const deadline = at + topics.slots.ordinaryDueMinutes.value * 60_000;
  expect(await closedDoseWindows('Doha', plan, at - 1, deadline - 1)).toEqual([]);
  const result = await closedDoseWindows('Doha', plan, at - 1, deadline);
  expect(result).toHaveLength(1);
  expect(result[0]).toMatchObject({ slot: 'iftar', closedAt: new Date(deadline).toISOString() });
  expect(await closedDoseWindows('Doha', plan, at - 1, deadline + 1)).toEqual(result);
  expect(await closedDoseWindows('Doha', plan, at - 1, deadline + 1, deadline - 1)).toEqual([]);
  expect(await closedDoseWindows('Doha', plan, at - 1, deadline + 1, deadline)).toEqual(result);
});

test('a normal-schedule dose closes after its ordinary window', async () => {
  const at = Date.parse('2027-03-21T09:15:00Z');
  const deadline = at + topics.slots.ordinaryDueMinutes.value * 60_000;
  const normal: PatientPlan = {
    ...plan, scheduleKind: 'normal',
    lines: [{
      ...plan.lines[0], slot: null,
      timing: { kind: 'fixed-clock', localTime: '12:15', timeZone: 'Asia/Qatar' },
    } as PatientPlan['lines'][number]],
  };
  expect(await closedDoseWindows('Doha', normal, at - 1, deadline - 1)).toEqual([]);
  const closed = await closedDoseWindows('Doha', normal, at - 1, deadline);
  expect(closed).toHaveLength(1);
  expect(closed[0]).toMatchObject({ slot: null, closedAt: new Date(deadline).toISOString() });
});

test('caregiver pushes identify the patient and use caregiver wording', async () => {
  const { monitorPushContent } = await import('../lib/monitoring/copy');
  const push = monitorPushContent({ role: 'caregiver', type: 'glucoseOutOfRange', slot: null, patientName: 'Abu Khalid' }, 'en');
  expect(push.title).toContain('Abu Khalid');
  expect(push.next).toContain('alert inbox');
  expect(push.next).not.toContain('Break your fast now');
});

test('pharmacist pushes identify the patient and direct staff to the board', async () => {
  const { monitorPushContent } = await import('../lib/monitoring/copy');
  const push = monitorPushContent({ role: 'pharmacist', type: 'sos', slot: null, patientName: 'Abu Khalid' }, 'en');
  expect(push.title).toContain('Abu Khalid');
  expect(push.next).toContain('monitoring board');
});

test('red symptom alerts direct the patient to the safety screen', async () => {
  const { alertCopy } = await import('../lib/monitoring/copy');
  expect(alertCopy({ type: 'alarmingSymptom', slot: null }, 'en').next).toContain('Break your fast');
  for (const type of types) {
    expect(alertCopy({ type, slot: 'iftar' }, 'en', 'other').title, type).not.toMatch(/\byou/i);
  }
});

test('an alert says today or yesterday by the calendar in Qatar, and older ones show the date', () => {
  const now = Date.parse('2026-12-22T21:30:00Z');
  const day = (value: string, lang: 'en' | 'ar' = 'en') => alertTime(value, lang, now).day;
  expect(day('2026-12-22T21:05:00Z')).toBe('Today');
  expect(day('2026-12-22T20:55:00Z')).toBe('Yesterday');
  expect(day('2026-12-22T20:55:00Z', 'ar')).toBe('أمس');
  expect(day('2026-12-21T20:55:00Z')).toBe('Dec 21, 2026');
  expect(day('2026-12-23T21:05:00Z')).toBe('Dec 24, 2026');
});
