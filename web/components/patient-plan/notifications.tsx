'use client';

import { Bell } from 'lucide-react';
import { createContext, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { appClock, now } from '../../lib/clock';
import { Message } from '../../lib/messages';
import { alertClient, sessionStartedEvent } from '../../lib/monitoring/browser';
import {
  notificationClient, publicKeyBytes, saveNotificationState, sendToNotificationWorker, showTimedDose,
  subscriptionMatchesKey, workerRegistration,
} from '../../lib/notifications/browser';
import type { NotificationFiring, NotificationPlan } from '../../lib/notifications/model';
import { notificationPayload } from '../../lib/notifications/payload';
import { localDoseNotification } from '../../lib/notifications/schedule';
import { subscribePatientPlanUpdates, type PlanEvent } from '../../lib/patient-plan/update-events';
import type { ShellLanguage } from '../../lib/shell/routes';
import { HomeScreenSteps, useNeedsHomeScreen } from '../shell/home-screen-steps';
import { Button } from '../ui/button';

export const PageNotificationPlan = createContext<(plan: NotificationPlan | null) => void>(() => {});

export function PatientNotificationRuntime({ lang, children }: { lang: ShellLanguage; children?: ReactNode }) {
  const pagePlan = useRef<NotificationPlan | null>(null);
  const receive = useRef<((plan: NotificationPlan | null) => void) | null>(null);
  const publish = useCallback((plan: NotificationPlan | null) => {
    pagePlan.current = plan;
    const apply = receive.current;
    if (plan) apply?.(plan);
    else queueMicrotask(() => {
      if (!pagePlan.current && receive.current === apply) apply?.(null);
    });
  }, []);
  const pathname = usePathname();
  useEffect(() => {
    if (!('serviceWorker' in navigator) || !('Notification' in window)) return;
    const cancellation = new AbortController();
    const canCheckPlan = !pathname?.split('/').includes('console');
    const receipts = new Map<string, { tag: string; version: string; timing?: NotificationFiring }>();
    let active: { plan: NotificationPlan } | null = null;
    let checking = false;
    let previous: number | undefined;
    let lock: WakeLockSentinel | undefined;
    let locking = false;
    let generation = 0;
    let unsubscribe: (() => void) | undefined;
    let ticker: number | undefined;
    let refresher: number | undefined;
    let checkPlan = canCheckPlan;
    let catchUp: number | undefined;

    async function keepScreenOn() {
      const shouldLock = active?.plan.fake && active.plan.active && document.visibilityState === 'visible';
      if (!shouldLock) {
        void lock?.release().catch(() => undefined);
        lock = undefined;
      } else if ((!lock || lock.released) && !locking && 'wakeLock' in navigator) {
        locking = true;
        try {
          const nextLock = await navigator.wakeLock.request('screen');
          if (cancellation.signal.aborted || !active?.plan.fake || !active.plan.active) await nextLock.release();
          else lock = nextLock;
        } catch {
          // Browsers can refuse a wake lock when hidden or on low battery.
        } finally {
          locking = false;
        }
      }
    }

    async function refresh(seed?: NotificationPlan) {
      if (refresher === undefined) return;
      const request = ++generation;
      if (seed) {
        // The page's plan rings at once, also when the checks below cannot reach the server. The worker shows a reminder
        // only for the account that it is bound to.
        if (active?.plan.active?.id !== seed.active?.id) previous = undefined;
        active = { plan: seed };
      }
      try {
        const state = seed ? { plan: seed } : checkPlan ? await notificationClient(cancellation.signal) : null;
        if (cancellation.signal.aborted || request !== generation) return;
        if (!state) checkPlan = false;
        // Non-patients can still receive alerts through the monitor endpoint.
        const recipient = state?.plan.patientId ?? (await alertClient(cancellation.signal))?.viewer.id ?? null;
        if (cancellation.signal.aborted || request !== generation) return;
        if (!recipient) {
          stop();
          receipts.clear();
          active = null;
          previous = undefined;
          void keepScreenOn();
        }
        if (active?.plan.active?.id !== state?.plan.active?.id) previous = undefined;
        if (state && !unsubscribe) unsubscribe = subscribePatientPlanUpdates(planChanged);
        if (!state && unsubscribe) { unsubscribe(); unsubscribe = undefined; }
        const registration = await navigator.serviceWorker.getRegistration();
        if (cancellation.signal.aborted || request !== generation) return;
        if (registration?.active) {
          // Another tab can sign in to another account after this page was rendered.
          const account = seed ? (await alertClient(cancellation.signal))?.viewer.id ?? null : recipient;
          if (cancellation.signal.aborted || request !== generation) return;
          if (account !== recipient) return await refresh();
          await sendToNotificationWorker(registration.active, { kind: 'bind-notifications', patientId: recipient });
        }
        if (cancellation.signal.aborted || request !== generation) return;
        active = state;
        void keepScreenOn();
      } catch {
        // Without an answer nothing says that the plan changed, so its reminders continue.
        void keepScreenOn();
      }
    }

    async function flushReceipts() {
      for (const [id, receipt] of receipts) {
        try {
          await saveNotificationState({ kind: 'shown', ...receipt });
          if (receipts.get(id) === receipt) receipts.delete(id);
        } catch {
          // Leave the receipt queued so a failed write cannot stall later firings.
        }
      }
    }

    async function tick() {
      if (checking || !appClock.isSynced() || Notification.permission !== 'granted'
        || document.visibilityState !== 'visible' || !active?.plan.active) return;
      const current = now().getTime();
      const snapshot = active.plan;
      const plan = active.plan.active;
      const prior = previous;
      previous = current;
      if (prior === undefined || prior >= current) return;
      checking = true;
      try {
        const reminders = await localDoseNotification(plan, snapshot.city, prior, current);
        for (const reminder of reminders) {
          const { active: worker } = await workerRegistration();
          if (cancellation.signal.aborted || active?.plan.active?.id !== plan.id) break;
          if (worker) {
            const result = await showTimedDose(worker, notificationPayload(reminder, lang, snapshot.patientId));
            if (result.shown) {
              const id = result.timing?.id ?? reminder.tag;
              receipts.set(id, { tag: reminder.tag, version: plan.id, timing: result.timing });
            }
          }
        }
        if (reminders.length) await flushReceipts();
      } catch {
        // The server can send any occurrence the worker did not show.
      } finally {
        checking = false;
      }
    }

    function planChanged(event: PlanEvent) {
      ++generation;
      // Only a replaced plan must stop its reminders now. After any other event the plan in use keeps them.
      if (event === 'changed') {
        previous = undefined;
        active = null;
      }
      // PlanUpdates refreshes the page on this event. Read directly if that refresh stalls.
      if (event === 'joined' && pagePlan.current) {
        catchUp ??= window.setTimeout(() => {
          catchUp = undefined;
          void refresh();
        }, 1_000);
      } else {
        window.clearTimeout(catchUp);
        catchUp = undefined;
        void refresh();
      }
    }
    function visible() {
      previous = undefined;
      void keepScreenOn();
      if (document.visibilityState === 'visible') void refresh();
    }
    function start(seed?: NotificationPlan) {
      window.clearTimeout(catchUp);
      catchUp = undefined;
      checkPlan = canCheckPlan;
      ticker ??= window.setInterval(tick, 350);
      refresher ??= window.setInterval(() => { void refresh(); void flushReceipts(); }, 20_000);
      void refresh(seed);
    }
    function stop() {
      window.clearInterval(ticker);
      window.clearInterval(refresher);
      ticker = undefined;
      refresher = undefined;
    }
    const sessionStarted = () => start();
    receive.current = (plan) => {
      if (!plan) {
        active = null;
        previous = undefined;
        void keepScreenOn();
      }
      start(plan ?? undefined);
    };
    start(pagePlan.current ?? undefined);
    window.addEventListener('online', visible);
    document.addEventListener('visibilitychange', visible);
    window.addEventListener(sessionStartedEvent, sessionStarted);
    return () => {
      receive.current = null;
      window.clearTimeout(catchUp);
      cancellation.abort();
      stop();
      void lock?.release().catch(() => undefined);
      window.removeEventListener('online', visible);
      unsubscribe?.();
      document.removeEventListener('visibilitychange', visible);
      window.removeEventListener(sessionStartedEvent, sessionStarted);
    };
  }, [lang, pathname]);
  return <PageNotificationPlan.Provider value={publish}>{children}</PageNotificationPlan.Provider>;
}

export function NotificationOptIn({ lang, publicKey }: { lang: ShellLanguage; publicKey: string | null }) {
  const [state, setState] = useState<'ready' | 'saving' | 'enabled' | 'blocked' | 'error' | 'unavailable'>('ready');
  const needsHomeScreen = useNeedsHomeScreen();
  useEffect(() => {
    if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) return;
    let current = true;
    if (!publicKey) return;
    void workerRegistration().then(async (registration) => {
      const subscription = await registration.pushManager.getSubscription();
      if (!subscription || !subscriptionMatchesKey(subscription, publicKey)) return;
      if (current && subscription && Notification.permission === 'granted') {
        // Sync the stored locale and ownership after a profile or language change.
        return saveNotificationState({ kind: 'subscribe', language: lang, subscription: subscription.toJSON() })
          .then(() => { if (current) setState('enabled'); });
      }
    }).catch(() => undefined);
    return () => { current = false; };
  }, [lang, publicKey]);

  async function enable() {
    if (!('Notification' in window) || !('PushManager' in window) || !('serviceWorker' in navigator)) {
      setState('unavailable');
      return;
    }
    setState('saving');
    try {
      if (await Notification.requestPermission() !== 'granted') { setState('blocked'); return; }
      const [client, registration] = await Promise.all([notificationClient(), workerRegistration()]);
      if (!client?.publicKey) { setState('unavailable'); return; }
      if (!registration.active || !await sendToNotificationWorker(registration.active, {
        kind: 'bind-notifications', patientId: client.plan.patientId,
      })) throw new Error('Notification worker did not acknowledge the patient');
      const existing = await registration.pushManager.getSubscription();
      const matches = existing && subscriptionMatchesKey(existing, client.publicKey);
      if (existing && !matches) await existing.unsubscribe();
      const subscription = matches ? existing : await registration.pushManager.subscribe({
        userVisibleOnly: true, applicationServerKey: publicKeyBytes(client.publicKey),
      });
      await saveNotificationState({ kind: 'subscribe', language: lang, subscription: subscription.toJSON() });
      setState('enabled');
    } catch {
      setState('error');
    }
  }

  const label = lang === 'ar' ? 'التنبيهات' : 'Notifications';
  if (needsHomeScreen) return <section aria-label={label}><HomeScreenSteps lang={lang} /></section>;
  return <section className="space-y-2" aria-label={label}>
    {state !== 'enabled' && <Button type="button" onClick={enable} disabled={state === 'saving'}
      className="gap-2 border border-line bg-surface text-brand-deep hover:bg-brand-soft active:bg-brand-soft">
      <Bell size={20} aria-hidden="true" />
      <Message id={state === 'saving' ? 'notifications.saving' : 'notifications.enable'} lang={lang} params={{}} />
    </Button>}
    {state !== 'ready' && state !== 'saving' && <p role="status" className="text-body text-muted-ink">
      <Message id={'notifications.opt-in.' + state} lang={lang} params={{}} />
    </p>}
  </section>;
}
