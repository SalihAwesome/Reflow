import defaults from '../../generated/shared/wearing-off.json';
import type { SlotId } from '../contracts';
import { scheduledDay } from './schedule';

const minuteMs = 60_000;
const hourMs = 60 * minuteMs;

export type WearingOffDose = {
  lineId: string;
  slot: SlotId | null;
  plannedAtMs: number;
  takenAtMs: number | null;
};

type WearingOffSummary = {
  id: string;
  timeMs: number;
  tremorShareBps: number;
  activity: number;
  simulated: boolean;
};

export type WearingOffPoint = {
  summaryId: string;
  doseAtMs: number;
  hours: number;
  tremorShareBps: number;
  slot: SlotId | null;
  lineId: string;
  timing: 'taken' | 'planned';
  simulated: boolean;
};

type Rise = { day: string; elapsedMs: number };

function median(values: number[]) {
  values.sort((a, b) => a - b);
  const middle = Math.floor(values.length / 2);
  return (values[middle] + values[values.length - middle - 1]) / 2;
}

export function wearingOff(summaries: readonly WearingOffSummary[], doseLogs: readonly WearingOffDose[]) {
  const doses = doseLogs.map((dose) => ({ ...dose, time: dose.takenAtMs ?? dose.plannedAtMs }))
    .sort((a, b) => a.time - b.time || Number(a.takenAtMs !== null) - Number(b.takenAtMs !== null));
  const readings = [...new Map(summaries.map((summary) => [summary.id, summary])).values()]
    .sort((a, b) => a.timeMs - b.timeMs || a.id.localeCompare(b.id));
  const buckets = doses.map(() => [new Map<number, WearingOffSummary>(), new Map<number, WearingOffSummary>()]);
  let doseIndex = -1;
  for (const summary of readings) {
    while (doseIndex + 1 < doses.length && doses[doseIndex + 1].time <= summary.timeMs) doseIndex++;
    if (doseIndex < 0) continue;
    const minute = Math.floor(summary.timeMs / minuteMs);
    const group = buckets[doseIndex][Number(summary.simulated)];
    if (!group.has(minute)) group.set(minute, summary);
  }

  const points: WearingOffPoint[] = [];
  const events: { level: 'amber'; summaryId: string; lineId: string }[] = [];
  const risesByLine = new Map<string, Rise[]>();
  for (const [index, dose] of doses.entries()) {
    for (const group of buckets[index]) {
      const samples = [...group.values()];
      const baseline = samples.slice(0, defaults.baselineMinutes);
      if (baseline.length === 0) continue;
      const baselineShare = median(baseline.map((sample) => sample.tremorShareBps));
      const baselineActivity = median(baseline.map((sample) => sample.activity));
      const day = scheduledDay(dose.plannedAtMs);
      const key = dose.lineId + ':' + baseline[0].simulated;
      const rises = risesByLine.get(key) ?? [];
      risesByLine.set(key, rises);

      let lastHighMinute = -Infinity;
      let highMinutes = 0;
      let reported = false;
      for (const [sampleIndex, sample] of samples.entries()) {
        if (sample.activity > baselineActivity) continue;
        const elapsedMs = sample.timeMs - dose.time;
        points.push({
          summaryId: sample.id, doseAtMs: dose.time, hours: elapsedMs / hourMs,
          tremorShareBps: sample.tremorShareBps, slot: dose.slot, lineId: dose.lineId,
          timing: dose.takenAtMs === null ? 'planned' : 'taken', simulated: sample.simulated,
        });
        if (dose.takenAtMs === null || sampleIndex < defaults.baselineMinutes ||
            sample.tremorShareBps - baselineShare < defaults.minimumRiseBps) continue;
        const minute = Math.floor(sample.timeMs / minuteMs);
        highMinutes = minute === lastHighMinute + 1 ? highMinutes + 1 : 1;
        lastHighMinute = minute;
        if (highMinutes !== defaults.sustainedMinutes) continue;
        if (!reported && rises.some((previous) => previous.day !== day &&
            Math.abs(previous.elapsedMs - elapsedMs) <= defaults.matchingMinutes * minuteMs)) {
          events.push({ level: 'amber', summaryId: sample.id, lineId: dose.lineId });
          reported = true;
        }
        rises.push({ day, elapsedMs });
      }
    }
  }
  return { points, events };
}
