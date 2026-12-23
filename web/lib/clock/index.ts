import { clockReadingSchema } from './types';

const system = { wallTime: () => Date.now(), monotonicTime: () => performance.now() };
export const wallTime = system.wallTime;

export function createClock(clock = system) {
  let anchor: { monotonicMs: number; wallMs: number; offsetMs: number } | undefined;
  let latestSync = 0;

  return {
    isSynced: () => anchor !== undefined,
    now() {
      if (!anchor) return new Date(clock.wallTime());
      return new Date(anchor.wallMs + (clock.monotonicTime() - anchor.monotonicMs) + anchor.offsetMs);
    },
    // How far the phone's own clock is off. A start without internet restores it, because it cannot ask the server.
    correction: () => anchor && Math.round(anchor.wallMs + anchor.offsetMs + clock.monotonicTime() - anchor.monotonicMs - clock.wallTime()),
    restore(correctionMs: number) {
      anchor ??= { monotonicMs: clock.monotonicTime(), wallMs: clock.wallTime() + correctionMs, offsetMs: 0 };
    },
    async sync(sample: () => Promise<unknown>) {
      const sequence = ++latestSync;
      const phoneWallMs = clock.wallTime();
      const sentAt = clock.monotonicTime();
      const { serverTimeMs, offsetMs } = clockReadingSchema.parse(await sample());
      const receivedAt = clock.monotonicTime();
      if (sequence !== latestSync) return;

      const roundTripMs = receivedAt - sentAt;
      const skewMs = serverTimeMs - (phoneWallMs + roundTripMs / 2);
      anchor = {
        monotonicMs: receivedAt,
        wallMs: phoneWallMs + roundTripMs + skewMs,
        offsetMs,
      };
    },
  };
}

export const appClock = createClock();
export const now = appClock.now;
