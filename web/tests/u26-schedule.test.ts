import { expect, test } from 'vitest';
import { createClock } from '../lib/clock';
import type { PatientPlan } from '../lib/patient-plan/model';
import { buildPatientDay, nextPatientDose } from '../lib/patient-plan/schedule';

test('uses normal times after the last day when the patient accepts the switch-back version', () => {
  const id = '26000000-0000-4000-8000-000000000001';
  const normal: PatientPlan & { scheduleKind: 'normal' } = {
    id, scheduleKind: 'normal', version: 2, pharmacist: 'Demo pharmacist',
    lines: [{
      id, medicineId: id, name: 'Fixture medicine', photo: false, kind: 'scheduled', slot: null,
      timing: { kind: 'fixed-clock', localTime: '12:15', timeZone: 'Asia/Qatar' },
      quantity: 1, unit: 'tablet',
    }],
  };
  const ramadan: PatientPlan = { ...normal, scheduleKind: 'ramadan', version: 1, lines: [] };
  let wallTime = Date.parse('2027-03-08T08:00:00Z');
  const clock = createClock({ wallTime: () => wallTime, monotonicTime: () => 0 });
  expect(nextPatientDose(buildPatientDay('Doha', [ramadan], clock.now()), clock.now())).toBeNull();
  wallTime = Date.parse('2027-03-21T08:00:00Z');
  expect(nextPatientDose(buildPatientDay('Doha', [ramadan, normal], clock.now()), clock.now())).toBeNull();
  expect(nextPatientDose(buildPatientDay('Doha', [normal], clock.now()), clock.now())).toMatchObject({
    time: Date.parse('2027-03-21T09:15:00Z'), minutes: 75, slot: null, lines: normal.lines,
  });
});
