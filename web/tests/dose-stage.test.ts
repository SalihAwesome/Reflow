import { expect, test } from 'vitest';
import {
  clockValue, doseOpens, doseStage, lastTaken, namedTime, onTime, takenAround, takenEarly, type StagedDose,
} from '../lib/daily-use/stage';
import { stageVectors } from '../lib/daily-use/stage-vectors';

const minute = 60_000;
const time = Date.parse('2027-02-10T15:00:00Z');
const at = (minutes: number, ms = 0) => time + minutes * minute + ms;

test.each([
  ['night', at(-30, -1), 'not-yet'], ['night', at(-30), 'due'], ['night', time, 'due'],
  ['night', at(30, -1), 'due'], ['night', at(30), 'past'], [null, at(-30), 'due'], ['suhoor', at(-31), 'not-yet'],
  ['iftar', at(-30), 'not-yet'], ['iftar', at(0, -1), 'not-yet'], ['iftar', time, 'due'],
  ['iftar', at(30, -1), 'due'], ['iftar', at(30), 'past'],
] as const)('a %s dose at %i is %s', (slot, now, stage) => {
  expect(doseStage({ slot, time }, now)).toBe(stage);
});

test('the margin, the time to record and an early take', () => {
  expect(doseOpens({ slot: 'night', time })).toBe(at(-30));
  expect(doseOpens({ slot: 'iftar', time })).toBe(time);
  expect(onTime(time)).toBe(time + 30_000);
  expect(takenEarly({ slot: 'iftar', time, takenAt: at(-1) })).toBe(true);
  expect(takenEarly({ slot: 'iftar', time, takenAt: time })).toBe(false);
  expect(takenEarly({ slot: 'night', time, takenAt: null })).toBe(false);
});

const dose = (id: string, medicineId: string, planned: number, taken: number | null): StagedDose =>
  ({ id, medicineId, slot: null, time: at(planned), takenAt: taken === null ? null : at(taken) });

test.each([
  ['takes 59 minutes apart', 60, 'same', 59, true], ['takes 60 minutes apart', 60, 'same', 60, false],
  ['a take named before the earlier one', 60, 'same', -59, true], ['doses planned 59 minutes apart', 59, 'same', 0, false],
  ['another medicine', 720, 'other', 0, false],
] as const)('the repeat question for %s', (_name, planned, medicine, apart, asks) => {
  const doses = [dose('first', 'same', 0, 0), dose('second', medicine, planned, null)];
  expect(takenAround(doses, doses[1], at(apart)) !== null).toBe(asks);
});

test('the latest other take of the medicine is named', () => {
  const doses = [dose('a', 'm', -720, -20), dose('b', 'm', -360, -10), dose('c', 'm', 0, 5)];
  expect(lastTaken(doses, doses[2])).toBe(at(-10));
  expect(lastTaken([doses[2]], doses[2])).toBeNull();
});

test('a named clock time is read on the day of the dose in Doha and is never ahead of now', () => {
  expect(clockValue(time)).toBe('18:00');
  expect(namedTime(time, '17:40', at(0))).toBe(at(-20, 30_000));
  expect(namedTime(time, '18:00', at(0, 10_000))).toBe(at(0, 10_000));
  expect(namedTime(time, '18:01', at(0))).toBeNull();
  // 00:10 in Doha is still the day before in UTC.
  expect(namedTime(Date.parse('2027-02-10T21:10:00Z'), '00:05', Date.parse('2027-02-10T22:00:00Z')))
    .toBe(Date.parse('2027-02-10T21:05:30Z'));
});

test('a time before midnight belongs to the dose of the next morning', () => {
  const suhoor = Date.parse('2027-02-11T00:30:00Z');
  const justAfterMidnight = Date.parse('2027-02-10T21:05:00Z');
  expect(namedTime(suhoor, '23:50', justAfterMidnight)).toBe(Date.parse('2027-02-10T20:50:30Z'));
  // Six hours before is the limit, and nothing changes for a time later today.
  expect(namedTime(suhoor, '21:30', justAfterMidnight)).toBe(Date.parse('2027-02-10T18:30:30Z'));
  expect(namedTime(suhoor, '21:29', justAfterMidnight)).toBeNull();
  expect(namedTime(suhoor, '03:00', justAfterMidnight)).toBeNull();
});

test('the vectors for the app survive JSON and cover every stage', () => {
  const vectors = stageVectors();
  expect(JSON.parse(JSON.stringify(vectors))).toEqual(vectors);
  expect(new Set(vectors.stages.map(({ stage }) => stage))).toEqual(new Set(['not-yet', 'due', 'past']));
  expect(vectors.repeats.map(({ takenAround }) => takenAround !== null)).toEqual([true, false, true, false, true, false, false, true]);
});
