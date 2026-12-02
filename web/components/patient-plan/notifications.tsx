'use client';

import { Bell, BellRing } from 'lucide-react';
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { appClock, now } from '../../lib/clock';
import { Message } from '../../lib/messages';
import { alertClient, sessionStartedEvent } from '../../lib/monitoring/browser';
import {
  notificationClient, publicKeyBytes, saveNotificationState, sendToNotificationWorker, showTimedDose,
  subscriptionMatchesKey, workerRegistration,
} from '../../lib/notifications/browser';
import type { NotificationFiring } from '../../lib/notifications/model';
import { notificationPayload } from '../../lib/notifications/payload';
import { localDoseNotification } from '../../lib/notifications/schedule';
import { subscribePatientPlanUpdates } from '../../lib/patient-plan/update-events';
import type { ShellLanguage } from '../../lib/shell/routes';
import { Button } from '../ui/button';

export function PatientNotificationRuntime({ lang }: { lang: ShellLanguage }) {
  const pathname = usePathname();
  useEffect(() => {
    if (!('serviceWorker' in navigator) || !('Notification' in window)) return;
    const cancellation = new AbortController();
    const canCheckPlan = !pathname?.split('/').includes('console');
    const receipts = new Map<string, { tag: string; version: string; timing?: NotificationFiring }>();
    let active: Awaited<ReturnType<typeof notificationClient>> = null;
    let checking = false;
    let previous: number | undefined;
    let lock: WakeLockSentinel | undefined;
    let locking = false;
    let generation = 0;
    let unsubscribe: (() => void) | undefined;
    let ticker: number | undefined;
    let refresher: number | undefined;
    let checkPlan = canCheckPlan;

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

    async function refresh() {
      if (refresher === undefined) return;
      const request = ++generation;
      try {
        const state = checkPlan ? await notificationClient(cancellation.signal) : null;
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
          await sendToNotificationWorker(registration.active, { kind: 'bind-notifications', patientId: recipient });
        }
        if (cancellation.signal.aborted || request !== generation) return;
        active = state;
        void keepScreenOn();
      } catch {
        if (request === generation) {
          active = null;
          previous = undefined;
          void keepScreenOn();
        }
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
          if (cancellation.signal.aborted || active?.plan.active?.id !== plan.id) break;
          const { active: worker } = await workerRegistration();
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

    function planChanged() {
      previous = undefined;
      active = null;
      void refresh();
    }
    function visible() {
      previous = undefined;
      void keepScreenOn();
      if (document.visibilityState === 'visible') void refresh();
    }
    function start() {
      checkPlan = canCheckPlan;
      ticker ??= window.setInterval(tick, 350);
      refresher ??= window.setInterval(() => { void refresh(); void flushReceipts(); }, 20_000);
      void refresh();
    }
    function stop() {
      window.clearInterval(ticker);
      window.clearInterval(refresher);
      ticker = undefined;
      refresher = undefined;
    }
    start();
    window.addEventListener('online', visible);
    document.addEventListener('visibilitychange', visible);
    window.addEventListener(sessionStartedEvent, start);
    return () => {
      cancellation.abort();
      stop();
      void lock?.release().catch(() => undefined);
      window.removeEventListener('online', visible);
      unsubscribe?.();
      document.removeEventListener('visibilitychange', visible);
      window.removeEventListener(sessionStartedEvent, start);
    };
  }, [lang, pathname]);
  return null;
}

export function NotificationOptIn({ lang }: { lang: ShellLanguage }) {
  const [state, setState] = useState<'ready' | 'saving' | 'enabled' | 'blocked' | 'error' | 'unavailable'>('ready');
  useEffect(() => {
    if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) return;
    let current = true;
    void Promise.all([workerRegistration(), notificationClient()]).then(async ([registration, client]) => {
      const subscription = await registration.pushManager.getSubscription();
      if (!client?.publicKey || !subscription || !subscriptionMatchesKey(subscription, client.publicKey)) return;
      if (current && subscription && Notification.permission === 'granted') {
        // Sync the stored locale and ownership after a profile or language change.
        return saveNotificationState({ kind: 'subscribe', language: lang, subscription: subscription.toJSON() })
          .then(() => { if (current) setState('enabled'); });
      }
    }).catch(() => undefined);
    return () => { current = false; };
  }, [lang]);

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

  return <section className="space-y-2" aria-label={lang === 'ar' ? 'التنبيهات' : 'Notifications'}>
    {state !== 'enabled' && <Button type="button" variant="outline" onClick={enable} disabled={state === 'saving'}>
      <Bell size={20} aria-hidden="true" className="text-brand" />
      <Message id={state === 'saving' ? 'notifications.saving' : 'notifications.enable'} lang={lang} params={{}} />
    </Button>}
    {state !== 'ready' && state !== 'saving' && <p role="status" className={state === 'enabled' ? 'flex items-center gap-2 text-body text-green-ink' : 'text-body text-muted-ink'}>
      {state === 'enabled' && <BellRing size={20} aria-hidden="true" className="shrink-0" />}
      <Message id={'notifications.opt-in.' + state} lang={lang} params={{}} />
    </p>}
  </section>;
}
