'use client';

import { useContext, useEffect, useLayoutEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { appClock, now } from '../../lib/clock';
import { localDay } from '../../lib/daily-use/history';
import type { DoseLogEntry } from '../../lib/daily-use/occurrence';
import type { NotificationPlan } from '../../lib/notifications/model';
import { savePlan } from '../../lib/offline/client';
import { subscribePatientPlanUpdates } from '../../lib/patient-plan/update-events';
import { useShellLanguage } from '../shell/runtime';
import { PageNotificationPlan } from './notifications';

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

export function PlanUpdates({ plan, logs }: { plan: NotificationPlan; logs?: readonly DoseLogEntry[] }) {
  const publish = useContext(PageNotificationPlan);
  useLayoutEffect(() => {
    publish(plan);
    return () => publish(null);
  }, [plan, publish]);
  const lang = useShellLanguage();
  useEffect(() => {
    const page = new AbortController();
    void savePlan(plan, lang, logs, page.signal).catch(() => undefined);
    return () => page.abort();
  }, [plan, lang, logs]);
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
  const { city } = plan;
  useEffect(() => {
    // The page lists the doses of one day, so a page that stays open past midnight reads the new one.
    let shown: string | null = null;
    const timer = setInterval(() => {
      if (!appClock.isSynced() || !navigator.onLine) return;
      const today = localDay(now(), city);
      if (shown !== null && shown !== today) router.refresh();
      shown = today;
    }, 5_000);
    return () => clearInterval(timer);
  }, [city, router]);
  return null;
}
