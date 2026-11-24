import { bandProtocol, encodeEvent, encodeSummary } from './protocol';
import type { BandEventRecord, BandSummaryRecord } from './protocol';

export type BandScene = 'rest' | 'lowSugarWarning' | 'fall' | 'threeTaps' | 'wearingOff';
export type SimulatedBandRecord = { afterMs: number; characteristic: 'summary' | 'event'; bytes: Uint8Array };

const summaryIntervalMs = bandProtocol.summaryMinutes.value * 60_000;
const resting: Omit<BandSummaryRecord, 'timeMs' | 'simulated'> = {
  tremorShareBps: 250,
  tremorMinutes: 0,
  heartRateBpm: 72,
  skinConductanceResponses: 1,
  activity: 2,
  batteryPercent: 95,
};

// These inputs are fictional sensor readings used to script the demo scenes.
export function simulateBand(scene: BandScene, startTimeMs: number): SimulatedBandRecord[] {
  const output: SimulatedBandRecord[] = [];
  function summary(minute: number, features: Partial<typeof resting> = {}) {
    const afterMs = minute * summaryIntervalMs;
    output.push({ afterMs, characteristic: 'summary', bytes: encodeSummary({
      ...resting, ...features, timeMs: startTimeMs + afterMs, simulated: true,
    }) });
  }
  function event(afterMs: number, type: BandEventRecord['type'], features: Partial<typeof resting> = {}) {
    const { tremorShareBps, heartRateBpm, skinConductanceResponses, activity } = { ...resting, ...features };
    output.push({ afterMs, characteristic: 'event', bytes: encodeEvent({
      type, confidenceBps: 9000, tremorShareBps, heartRateBpm, skinConductanceResponses, activity,
      timeMs: startTimeMs + afterMs, simulated: true,
    }) });
  }
  switch (scene) {
    case 'rest':
      for (let minute = 1; minute <= 5; minute++) summary(minute);
      break;
    case 'lowSugarWarning': {
      const features = { tremorShareBps: 1800, heartRateBpm: 96, skinConductanceResponses: 8 };
      summary(1);
      summary(2, features);
      event(2 * summaryIntervalMs + 500, 'lowSugarWarning', features);
      event(2 * summaryIntervalMs + 500, 'longBuzz', features);
      break;
    }
    case 'fall':
      summary(1);
      event(summaryIntervalMs + 5_000, 'fall', { activity: 30 });
      break;
    case 'threeTaps':
      summary(1);
      // A simulated SOS is emitted at the third tap, after taps at +300 and +600 ms.
      event(summaryIntervalMs + 900, 'sos');
      break;
    case 'wearingOff': {
      const shares = [250, 650, 1200, 2200, 3400];
      for (const [index, tremorShareBps] of shares.entries()) {
        summary(index + 1, { tremorShareBps, tremorMinutes: index });
      }
      event(5 * summaryIntervalMs + 500, 'wearingOff', { tremorShareBps: 3400 });
      break;
    }
  }
  return output;
}

export async function* playBandScene(
  scene: BandScene,
  startTimeMs: number,
  wait: (delayMs: number) => Promise<void>,
): AsyncGenerator<SimulatedBandRecord> {
  let elapsedMs = 0;
  for (const packet of simulateBand(scene, startTimeMs)) {
    if (packet.afterMs > elapsedMs) await wait(packet.afterMs - elapsedMs);
    elapsedMs = packet.afterMs;
    yield packet;
  }
}
