import { createBandLink, type BandClock, type BandPlan } from './link';
import type { BandPacket, BandSource } from './source';

export type BandConnectionStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting';

export function connectBand(
  source: BandSource,
  settings: () => { plan: BandPlan; clock: BandClock; raw: boolean },
  packet: (value: BandPacket) => void,
  status: (value: BandConnectionStatus) => void,
) {
  const link = createBandLink(source.writeConfig);
  let attempt = 0;
  let stopped = false;
  let online = false;
  let opening = false;
  let again = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function retry() {
    if (stopped) return;
    online = false;
    if (opening) {
      again = true;
      return;
    }
    clearTimeout(timer);
    status('reconnecting');
    const delay = Math.min(1_000 * 2 ** attempt, 15_000);
    attempt = Math.min(attempt + 1, 4);
    timer = setTimeout(() => { void open(); }, delay);
  }

  async function write(reconnected: boolean) {
    const { plan, clock, raw } = settings();
    await link.update(plan, clock, raw, reconnected);
  }

  async function open() {
    opening = true;
    again = false;
    try {
      await source.connect(packet, retry);
      if (stopped) return source.close();
      await write(true);
      if (stopped || again) return;
      online = true;
      attempt = 0;
      status('connected');
    } catch {
      if (!stopped) again = true;
    } finally {
      opening = false;
      if (again) retry();
    }
  }

  status('connecting');
  void open();
  return {
    async update() {
      if (online) {
        try { await write(false); }
        catch (error) {
          source.close();
          retry();
          throw error;
        }
      }
    },
    close() {
      stopped = true;
      clearTimeout(timer);
      source.close();
    },
  };
}
