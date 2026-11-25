import { expect, test } from 'vitest';
import { wearingOff, type WearingOffDose } from '../lib/band/wearing-off';

const minute = 60_000;
const hour = 60 * minute;
const doseTime = Date.parse('2027-02-10T01:00:00Z');

function dose(day: number, takenAtMs: number | null = doseTime + day * 24 * hour): WearingOffDose {
  return { lineId: 'levodopa-suhoor', slot: 'suhoor', plannedAtMs: doseTime + day * 24 * hour, takenAtMs };
}

function rise(timeMs: number, elapsed = 3 * hour, simulated = false) {
  return [250, 250, 250, 900, 950].map((tremorShareBps, index) => ({
    id: `${simulated}-${timeMs}-${index}`, simulated, activity: 2, tremorShareBps,
    timeMs: timeMs + (index < 3 ? (index + 1) * minute : elapsed + (index - 4) * minute),
  }));
}

test('aligns late taken taps to their real time and marks the planned fallback', () => {
  const late = doseTime + 20 * minute;
  expect(wearingOff(rise(late), [dose(0, late)]).points.at(-1))
    .toMatchObject({ hours: 3, timing: 'taken', slot: 'suhoor' });
  expect(wearingOff(rise(doseTime), [dose(0, null)]).points.at(-1))
    .toMatchObject({ hours: 3, timing: 'planned' });
});

test('raises amber only on the repeat at the same hours on a second day', () => {
  const yesterday = rise(doseTime);
  const today = rise(doseTime + 24 * hour);
  expect(wearingOff([...yesterday, ...yesterday], [dose(0)]).events).toEqual([]);
  expect(wearingOff([...today, ...yesterday], [dose(1), dose(0)]).events)
    .toEqual([{ level: 'amber', summaryId: today.at(-1)?.id, lineId: 'levodopa-suhoor' }]);
  expect(wearingOff([...yesterday, ...rise(doseTime + 24 * hour, 4 * hour)], [dose(0), dose(1)]).events)
    .toEqual([]);
});

test('planned doses, movement, and simulated readings cannot corroborate a measured rise', () => {
  const yesterday = rise(doseTime);
  const today = rise(doseTime + 24 * hour);
  expect(wearingOff([...yesterday, ...today], [dose(0), dose(1, null)]).events).toEqual([]);
  expect(wearingOff([...yesterday, ...rise(doseTime + 24 * hour, 3 * hour, true)], [dose(0), dose(1)]).events)
    .toEqual([]);
  const moving = today.map((point, index) => ({ ...point, activity: index >= 3 ? 20 : 2 }));
  expect(wearingOff([...yesterday, ...moving], [dose(0), dose(1)]).events).toEqual([]);
});
