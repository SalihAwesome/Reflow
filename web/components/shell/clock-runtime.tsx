'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { appClock } from '../../lib/clock';
import { restoreClockCorrection, saveClockCorrection } from '../../lib/clock/saved';
import { watchDemoClock } from '../../lib/clock/realtime';
import { clockResponseSchema, type RealtimeClock } from '../../lib/clock/types';

export function ClockRuntime() {
  const pathname = usePathname();
  useEffect(() => {
    let active = true;
    let refreshRunning = false;
    let refreshQueued = false;
    let subscription: { config: RealtimeClock; close: () => void } | undefined;
    let retry: ReturnType<typeof setTimeout> | undefined;

    function retryRefresh() {
      if (active && retry === undefined) {
        retry = setTimeout(() => {
          retry = undefined;
          refresh();
        }, 5_000);
      }
    }

    function connect(config: RealtimeClock | null) {
      if (config && subscription?.config.accessToken === config.accessToken &&
          subscription.config.pharmacyId === config.pharmacyId &&
          subscription.config.url === config.url) return;
      subscription?.close();
      subscription = undefined;
      if (active && config) {
        subscription = {
          config,
          close: watchDemoClock(config, refresh, () => {
            subscription = undefined;
            retryRefresh();
          }),
        };
      }
    }

    function refresh() {
      if (!active) return;
      if (refreshRunning) {
        refreshQueued = true;
        return;
      }
      refreshRunning = true;
      void appClock.sync(async () => {
        const response = await fetch('/api/clock', {
          cache: 'no-store',
          signal: AbortSignal.timeout(10_000),
        });
        if (!response.ok) throw new Error('Clock unavailable');
        const reading = clockResponseSchema.parse(await response.json());
        if (active) connect(reading.realtime);
        return reading;
      }).then(saveClockCorrection, () => {
        restoreClockCorrection();
        retryRefresh();
      }).finally(() => {
        refreshRunning = false;
        if (active && refreshQueued) {
          refreshQueued = false;
          refresh();
        }
      });
    }

    function whileVisible() {
      if (document.visibilityState === 'visible') refresh();
    }

    refresh();
    const refreshTimer = setInterval(refresh, 60_000);
    window.addEventListener('online', refresh);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', whileVisible);
    return () => {
      active = false;
      clearInterval(refreshTimer);
      clearTimeout(retry);
      subscription?.close();
      window.removeEventListener('online', refresh);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', whileVisible);
    };
  }, [pathname]);
  return null;
}
