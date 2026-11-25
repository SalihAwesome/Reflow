import { createClock } from '../clock';
import { watchDemoClock } from '../clock/realtime';
import { clockResponseSchema, type RealtimeClock } from '../clock/types';
import { bandStateUrl, stateSchema } from './contract';
import type { BandClock } from './link';

export class BandRequestError extends Error {
  constructor(public readonly status: number) { super('Band request failed'); }
}

export async function bandPost<T>(data: object): Promise<T> {
  const response = await fetch('/api/band', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new BandRequestError(response.status);
  return response.status === 204 ? undefined as T : response.json();
}

export async function loadBandState(time: number) {
  const response = await fetch(bandStateUrl(time), { cache: 'no-store', signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new BandRequestError(response.status);
  return stateSchema.parse(await response.json());
}

export function startBandClock(refreshState: (clock: BandClock) => Promise<void>, onError: () => void) {
  const clock = createClock();
  let offsetMs = 0;
  let closed = false;
  let inProgress = false;
  let queued = false;
  let socket: { input: RealtimeClock; close: () => void } | undefined;
  const read = (): BandClock => ({ correctedUtcMs: clock.now().getTime() - offsetMs, demoOffsetMs: offsetMs });

  function refresh() {
    if (closed) return;
    if (inProgress) {
      queued = true;
      return;
    }
    inProgress = true;
    void synchronize().catch(() => { if (!closed) onError(); }).finally(() => {
      inProgress = false;
      if (queued && !closed) {
        queued = false;
        refresh();
      }
    });
  }

  async function synchronize() {
    let reading: ReturnType<typeof clockResponseSchema.parse> | undefined;
    await clock.sync(async () => {
      const response = await fetch('/api/clock', { cache: 'no-store', signal: AbortSignal.timeout(10_000) });
      if (!response.ok) throw new BandRequestError(response.status);
      reading = clockResponseSchema.parse(await response.json());
      return reading;
    });
    if (!reading || closed) return;
    offsetMs = reading.offsetMs;
    const realtime = reading.realtime;
    if (!realtime || socket?.input.accessToken !== realtime.accessToken ||
      socket?.input.pharmacyId !== realtime.pharmacyId || socket?.input.url !== realtime.url) {
      socket?.close();
      socket = realtime ? {
        input: realtime, close: watchDemoClock(realtime, refresh, () => { socket = undefined; }),
      } : undefined;
    }
    await refreshState(read());
  }

  const timer = setInterval(refresh, 20_000);
  window.addEventListener('focus', refresh);
  window.addEventListener('online', refresh);
  refresh();
  return {
    read, refresh, close() {
      closed = true;
      clearInterval(timer);
      socket?.close();
      window.removeEventListener('focus', refresh);
      window.removeEventListener('online', refresh);
    },
  };

}
