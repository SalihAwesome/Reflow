import { expect, test } from 'vitest';
import { createClock } from '../lib/clock';
import { demoDay } from '../lib/clock/handlers';
import { fastingWindow } from '../lib/engine/fasting-window';
import { buildPatientDay, nextPatientDose, type PatientPlan } from '../lib/patient-plan/schedule';

const window = fastingWindow('Doha', demoDay.date);
const maghrib = Date.parse(window.maghrib);
const minute = 60_000;
const id = 'd0000000-0000-4000-8000-000000000001';
const line = {
  id, medicineId: id, name: 'Metformin', photo: false, kind: 'scheduled',
  slot: 'iftar', timing: null, quantity: 2, unit: 'tablet',
} as const;
const active: PatientPlan = {
  id, version: 1, pharmacist: 'Demo Pharmacist',
  lines: [line, { ...line, id: 'd0000000-0000-4000-8000-000000000002', slot: 'night' }],
};
const approved: PatientPlan = {
  ...active, id: 'd0000000-0000-4000-8000-000000000003', version: 2,
  lines: [{ ...line, slot: 'suhoor' }],
};

test('finds 1 h 30 min for iftar 90 minutes before the demo day maghrib', () => {
  const clock = createClock({ wallTime: () => maghrib - 90 * minute, monotonicTime: () => 0 });
  const day = buildPatientDay('Doha', [active], clock.now());
  expect(nextPatientDose(day, clock.now())).toMatchObject({ slot: 'iftar', minutes: 90, lines: [line] });
});

test('changes to the next dose after maghrib', () => {
  let time = maghrib - 1;
  const clock = createClock({ wallTime: () => time, monotonicTime: () => 0 });
  const day = buildPatientDay('Doha', [active], clock.now());
  expect(nextPatientDose(day, clock.now())?.slot).toBe('iftar');
  time = maghrib + 1;
  expect(nextPatientDose(day, clock.now())?.slot).toBe('night');
});

test('awaits acceptance before a new approval changes the countdown', () => {
  const now = new Date(maghrib - 90 * minute);
  expect(nextPatientDose(buildPatientDay('Doha', [active, approved], now), now)?.slot).toBe('iftar');
  expect(nextPatientDose(buildPatientDay('Doha', [null, approved], now), now)).toBeNull();
  expect(nextPatientDose(buildPatientDay('Doha', [approved], now), now)?.slot).toBe('suhoor');
});

test('includes fixed-clock and slot doses at the same instant', () => {
  const at = new Date(maghrib - 1);
  const localTime = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Qatar', hourCycle: 'h23', hour: '2-digit', minute: '2-digit',
  }).format(new Date(maghrib));
  const extra = {
    ...line, id: approved.id, slot: null,
    timing: { kind: 'fixed-clock', localTime, timeZone: 'Asia/Qatar' },
  } as const;
  const day = buildPatientDay('Doha', [{ ...active, lines: [line, extra] }], at);
  expect(nextPatientDose(day, at)).toMatchObject({ time: maghrib, lines: [line, extra] });
});
