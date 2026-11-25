import { expect, test } from 'vitest';
import { caregiverContextSchema, inviteTokenSchema } from '../lib/caregiver/model';

test('invitation tokens reject URLs and malformed input', () => {
  expect(inviteTokenSchema.safeParse('a'.repeat(64)).success).toBe(true);
  for (const input of ['', 'a'.repeat(63), 'A'.repeat(64), '../plan', 'x'.repeat(64)]) {
    expect(inviteTokenSchema.safeParse(input).success).toBe(false);
  }
});

test('caregiver data admits an empty linked-patient list and validates received plans', () => {
  expect(caregiverContextSchema.parse({
    role: 'caregiver', name: 'Fixture', id: '25000000-0000-4000-8000-000000000001', links: [], patients: [],
  }).patients).toEqual([]);
  expect(caregiverContextSchema.safeParse({
    role: 'caregiver', links: [], patients: [{ id: 'bad', name: 'Fixture', active: { version: -1 } }],
  }).success).toBe(false);
});
