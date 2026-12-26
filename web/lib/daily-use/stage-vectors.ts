import {
  doseMarginMs, doseOpens, doseStage, lastTaken, onTime, takenAround, takenEarly, type StagedDose,
} from './stage';
import type { SlotId } from '../contracts';

// Cases that both the website and the Android app are tested against. Times are UTC milliseconds.
const minute = 60_000;
const time = Date.parse('2027-02-10T15:00:00Z');

export function stageVectors() {
  const stages = ([null, 'iftar', 'suhoor', 'night'] as (SlotId | null)[]).flatMap((slot) => {
    const dose = { slot, time };
    return [-doseMarginMs - 1, -doseMarginMs, -minute, -1, 0, doseMarginMs - 1, doseMarginMs].map((offset) => ({
      slot, time, now: time + offset, opens: doseOpens(dose), onTime: onTime(time), stage: doseStage(dose, time + offset),
      takenEarly: takenEarly({ ...dose, takenAt: time + offset }),
    }));
  });

  const dose = (id: string, medicineId: string, after: number, takenAfter: number | null): StagedDose => ({
    id, medicineId, slot: null, time: time + after * minute, takenAt: takenAfter === null ? null : time + takenAfter * minute,
  });
  // [planned minutes between the doses, other medicine, minutes between the two takes]
  const pairs = [[60, false, 59], [60, false, 60], [60, false, -59], [59, false, 0], [720, false, 0], [720, true, 0]] as const;
  const repeats = [
    ...pairs.map(([planned, otherMedicine, apart]) => {
      const doses = [dose('first', 'medicine', 0, 0), dose('second', otherMedicine ? 'other' : 'medicine', planned, null)];
      return { doses, id: 'second', at: time + apart * minute };
    }),
    { doses: [dose('first', 'medicine', 0, null), dose('second', 'medicine', 720, null)], id: 'second', at: time },
    // The later of two earlier takes counts.
    { doses: [dose('a', 'medicine', -720, -20), dose('b', 'medicine', -360, -10), dose('c', 'medicine', 0, null)], id: 'c', at: time },
  ].map(({ doses, id, at }) => {
    const asked = doses.find((entry) => entry.id === id)!;
    return { doses, id, at, takenAround: takenAround(doses, asked, at), lastTaken: lastTaken(doses, asked) };
  });
  return { stages, repeats };
}
