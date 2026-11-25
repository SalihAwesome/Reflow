'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { appClock, now } from '../../lib/clock';
import { subscribePatientPlanUpdates } from '../../lib/patient-plan/update-events';

export function usePlanClock() {
  const [time, setTime] = useState<Date | null>(null);
  const [waiting, setWaiting] = useState(true);
  useEffect(() => {
    function tick() { if (appClock.isSynced()) setTime(now()); }
    const timer = setInterval(tick, 1_000);
    const initial = setTimeout(tick, 0);
    const timeout = setTimeout(() => setWaiting(false), 12_000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearTimeout(initial);
      clearTimeout(timeout);
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, []);
  return { time, clockUnavailable: !time && !waiting };
}

export function PlanUpdates() {
  const router = useRouter();
  useEffect(() => {
    const refresh = () => router.refresh();
    const unsubscribe = subscribePatientPlanUpdates(refresh);
    window.addEventListener('focus', refresh);
    window.addEventListener('online', refresh);
    return () => {
      unsubscribe();
      window.removeEventListener('focus', refresh);
      window.removeEventListener('online', refresh);
    };
  }, [router]);
  return null;
}
