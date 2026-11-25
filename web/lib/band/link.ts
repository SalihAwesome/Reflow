import modes from '../../generated/shared/band-modes.json';
import { bandClasses } from '../engine/plan';
import { bandProtocol, encodeConfig, type BandConfig } from './protocol';

export type BandPlan = { drugClasses: readonly string[]; doseTimesMs: readonly number[] };
export type BandClock = Pick<BandConfig, 'correctedUtcMs' | 'demoOffsetMs'>;

export function buildBandConfig(plan: BandPlan, clock: BandClock, rawStreamEnabled = bandProtocol.rawStreamEnabled.value): BandConfig {
  const active = new Set<string>(modes.alwaysOn.value);
  for (const drugClass of plan.drugClasses) {
    const bandClass = bandClasses[drugClass];
    if (bandClass) for (const mode of modes.classModes.value[bandClass]) active.add(mode);
  }
  return {
    ...clock, rawStreamEnabled, thresholds: [],
    activeModes: [...active].reduce((mask, mode) => mask | bandProtocol.modes[mode as keyof typeof bandProtocol.modes], 0),
    doseTimesMs: [...new Set(plan.doseTimesMs)].sort((a, b) => a - b),
  };
}

export function createBandLink(writeConfig: (bytes: Uint8Array) => Promise<void>) {
  let desired: BandConfig | undefined;
  let applied = '';
  let tail = Promise.resolve();
  const signature = (config: BandConfig) => JSON.stringify([
    config.demoOffsetMs, config.activeModes, config.rawStreamEnabled, config.doseTimesMs,
  ]);

  function write(force: boolean) {
    const job = tail.then(async () => {
      if (!desired) return;
      const config = desired;
      const key = signature(config);
      if (force || key !== applied) {
        await writeConfig(encodeConfig(config));
        applied = key;
      }
    });
    tail = job.catch(() => {});
    return job;
  }

  return {
    update(plan: BandPlan, clock: BandClock, raw?: boolean, force = false) {
      desired = buildBandConfig(plan, clock, raw);
      return write(force);
    },
    reconnect: () => write(true),
  };
}
