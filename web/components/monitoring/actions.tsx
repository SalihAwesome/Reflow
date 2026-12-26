'use client';

import { Bell, ClipboardList } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { z } from 'zod';
import { reviewHref } from '../../lib/console-review/routes';
import {
  publicKeyBytes, sendToNotificationWorker, subscriptionMatchesKey, workerRegistration,
} from '../../lib/notifications/browser';
import type { ShellLanguage } from '../../lib/shell/routes';
import { alertClient, sessionStartedEvent, updateMonitor } from '../../lib/monitoring/browser';
import { alertCopy, monitorMarkup } from '../../lib/monitoring/copy';
import type { MonitorViewer } from '../../lib/monitoring/model';
import { alertsHref } from '../../lib/monitoring/routes';
import { HomeScreenSteps, useNeedsHomeScreen } from '../shell/home-screen-steps';
import { Button } from '../ui/button';

export function AlertAction({ lang, id, close = false }: { lang: ShellLanguage; id: string; close?: boolean }) {
  const copy = monitorMarkup[lang];
  const router = useRouter();
  const [state, setState] = useState<'ready' | 'saving' | 'saved' | 'error'>('ready');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setState('saving');
    try {
      await updateMonitor(close ? { kind: 'close', id, note: data.get('note') } : { kind: 'ack', id });
      setState('saved');
      if (!close) document.getElementById('monitor-inbox-heading')?.focus();
      window.dispatchEvent(new Event('reflow-monitor-change'));
      router.refresh();
    } catch {
      setState('error');
    }
  }
  const disabled = state === 'saving' || state === 'saved';

  return <form onSubmit={submit} className="mt-3 grid gap-2">
    {close && <label className="grid gap-1 text-ui font-semibold text-ink">
      {copy.note}
      <textarea name="note" rows={2} maxLength={1000} required disabled={disabled}
        className="min-h-tap w-full rounded-control border border-line bg-surface px-3 py-2 font-normal" />
    </label>}
    <Button type="submit" disabled={disabled} className={close ? 'justify-self-start' : 'justify-self-start border border-line bg-surface text-brand-deep hover:bg-brand-soft active:bg-brand-soft'}>
      {state === 'saving' ? copy.saving : close ? copy.close : copy.ack}
    </Button>
    {state === 'error' && <p role="alert" className="text-ui text-red-ink">{copy.error}</p>}
  </form>;
}

export function MonitorOptIn({ lang }: { lang: ShellLanguage }) {
  const copy = monitorMarkup[lang];
  const [state, setState] = useState<'ready' | 'saving' | 'enabled' | 'error' | 'unavailable'>('ready');
  const needsHomeScreen = useNeedsHomeScreen();

  useEffect(() => {
    let current = true;
    // Refresh the locale and account binding for already enabled devices.
    async function sync() {
      const [client, registration] = await Promise.all([alertClient(), workerRegistration()]);
      const existing = await registration.pushManager.getSubscription();
      if (!current || !client?.publicKey || !existing || !subscriptionMatchesKey(existing, client.publicKey)
        || Notification.permission !== 'granted') return;
      await updateMonitor({ kind: 'subscribe', language: lang, subscription: existing.toJSON() });
      if (current) setState('enabled');
    }
    if ('Notification' in window && 'serviceWorker' in navigator && 'PushManager' in window) {
      void sync().catch(() => undefined);
    }
    return () => { current = false; };
  }, [lang]);

  async function enable() {
    if (!('Notification' in window) || !('PushManager' in window) || !('serviceWorker' in navigator)) {
      setState('unavailable');
      return;
    }
    setState('saving');
    try {
      if (await Notification.requestPermission() !== 'granted') { setState('unavailable'); return; }
      const [client, registration] = await Promise.all([alertClient(), workerRegistration()]);
      if (!client?.publicKey || !registration.active) { setState('unavailable'); return; }
      const bound = await sendToNotificationWorker(registration.active, { kind: 'bind-notifications', patientId: client.viewer.id });
      if (!bound) throw new Error('Alert worker could not bind this account');
      const existing = await registration.pushManager.getSubscription();
      const matches = existing && subscriptionMatchesKey(existing, client.publicKey);
      if (existing && !matches) await existing.unsubscribe();
      const subscription = matches ? existing : await registration.pushManager.subscribe({
        userVisibleOnly: true, applicationServerKey: publicKeyBytes(client.publicKey),
      });
      await updateMonitor({ kind: 'subscribe', language: lang, subscription: subscription.toJSON() });
      setState('enabled');
    } catch {
      setState('error');
    }
  }
  if (needsHomeScreen) return <HomeScreenSteps lang={lang} />;
  if (state === 'enabled') return null;
  return <div className="grid gap-2">
    <Button type="button" onClick={enable} disabled={state === 'saving'}
      className="justify-self-start gap-2 border border-line bg-surface text-brand-deep hover:bg-brand-soft active:bg-brand-soft">
      <Bell size={18} aria-hidden="true" />{state === 'saving' ? copy.saving : copy.enable}
    </Button>
    {state === 'unavailable' && <p role="status" className="text-ui text-muted-ink">{copy.pushUnavailable}</p>}
    {state === 'error' && <p role="alert" className="text-ui text-red-ink">{copy.error}</p>}
  </div>;
}

export function OpenPlan({ lang, patient }: { lang: ShellLanguage; patient: string }) {
  const copy = monitorMarkup[lang];
  const router = useRouter();
  const [state, setState] = useState<'ready' | 'saving' | 'error'>('ready');
  async function open() {
    setState('saving');
    try {
      const response = await updateMonitor({ kind: 'revision', patient });
      const { caseId } = z.object({ caseId: z.uuid() }).parse(await response.json());
      router.push(reviewHref(lang, caseId));
    } catch {
      setState('error');
    }
  }
  return <div className="grid gap-1">
    <Button onClick={open} disabled={state === 'saving'}
      className="gap-2 border border-line bg-surface px-3 text-brand-deep hover:bg-brand-soft active:bg-brand-soft">
      <ClipboardList size={18} aria-hidden="true" />{state === 'saving' ? copy.saving : copy.plan}
    </Button>
    {state === 'error' && <p role="alert" className="text-caption text-red-ink">{copy.error}</p>}
  </div>;
}

export function MonitorRefresh() {
  const router = useRouter();
  useEffect(() => {
    function refresh() {
      if (document.visibilityState === 'visible') router.refresh();
    }
    const id = window.setInterval(refresh, 20_000);
    window.addEventListener('focus', refresh);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('focus', refresh);
    };
  }, [router]);
  return null;
}

export function PendingAlerts({ lang }: { lang: ShellLanguage }) {
  const pathname = usePathname();
  const [pending, setPending] = useState<MonitorViewer['alerts']>([]);
  const show = Boolean(pathname) && pathname !== alertsHref(lang) && !pathname?.split('/').includes('console');
  useEffect(() => {
    if (!show) return;
    const controller = new AbortController();
    let latest = 0;
    let interval: number | undefined;
    async function refresh() {
      if (interval === undefined) return;
      const index = ++latest;
      try {
        const client = await alertClient(controller.signal);
        if (index === latest && !controller.signal.aborted) {
          if (!client) stop();
          // Only the patient can acknowledge an alert. A caregiver keeps the banner until the pharmacy closes it.
          setPending((client?.viewer.alerts ?? []).filter(({ level, acknowledged }) =>
            level !== 'green' && !(acknowledged && client?.viewer.role === 'patient')));
        }
      } catch {
        // Keep a visible alert while its refresh is temporarily unavailable.
      }
    }
    function start() {
      interval ??= window.setInterval(refresh, 20_000);
      void refresh();
    }
    function stop() {
      window.clearInterval(interval);
      interval = undefined;
    }
    start();
    window.addEventListener('focus', refresh);
    window.addEventListener('reflow-monitor-change', refresh);
    window.addEventListener(sessionStartedEvent, start);
    return () => {
      controller.abort();
      stop();
      window.removeEventListener('focus', refresh);
      window.removeEventListener('reflow-monitor-change', refresh);
      window.removeEventListener(sessionStartedEvent, start);
    };
  }, [show, pathname]);
  const first = pending.find(({ level }) => level === 'red') ?? pending[0];
  if (!show || !first) return null;
  const copy = monitorMarkup[lang];
  const more = pending.length - 1;
  return <div className={'border-b print:hidden ' + (first.level === 'red' ? 'border-red-ink bg-red-surface text-red-ink' : 'border-amber-ink bg-amber-surface text-amber-ink')}>
    <Link href={alertsHref(lang)} className="shell-gutter mx-auto flex min-h-tap max-w-patient items-center gap-3 py-2 text-body font-semibold">
      <Bell size={22} aria-hidden="true" className="shrink-0" />
      <span className="min-w-0 flex-1">{alertCopy(first, lang, first.patientName ? 'other' : 'patient').title}
        {more > 0 && <span className="font-normal"> {copy.more.replace('{count}', new Intl.NumberFormat(lang, { numberingSystem: lang === 'ar' ? 'arab' : 'latn' }).format(more))}</span>}
      </span>
      <span className="shrink-0 underline underline-offset-4">{copy.view}</span>
    </Link>
  </div>;
}
