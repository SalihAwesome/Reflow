'use client';

import { useContext, useEffect, useLayoutEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ClipboardList, ListChecks, TriangleAlert, WifiOff } from 'lucide-react';
import { appClock, now } from '../../lib/clock';
import { restoreClockCorrection } from '../../lib/clock/saved';
import { dailyDoses, localDay, withLogs, type DailyDose } from '../../lib/daily-use/history';
import { Message } from '../../lib/messages';
import { readSavedPlan, sendUnsentDoses, type SavedPlan } from '../../lib/offline/client';
import { offlineCopy } from '../../lib/offline/copy';
import type { PatientPlan } from '../../lib/patient-plan/model';
import { shellCopy } from '../../lib/shell/copy';
import { pageTitles } from '../../lib/shell/page-metadata';
import { entryPath, screenHref, type ScreenId, type ShellLanguage } from '../../lib/shell/routes';
import { DailyDoses } from '../daily-use/doses';
import { BreakFastGuide, FastingHelpRow, ReligiousGuidance } from '../daily-use/guide';
import { PatientCountdown } from '../patient-plan/countdown';
import { DayView } from '../patient-plan/day-view';
import { PageNotificationPlan } from '../patient-plan/notifications';
import { usePlanClock } from '../patient-plan/runtime';
import { PlanSkeleton } from '../patient-plan/skeleton';
import { ScheduleDate } from '../patient-plan/today';
import { ShellFrame } from '../shell/frame';
import { Notice } from '../shell/notice';
import { PageHeader } from '../shell/page-header';
import { Button, buttonVariants } from '../ui/button';
import { dayAndTime, RefusedDoses } from './unsent-doses';

const offlinePath = '/offline';
const pages: Record<string, ScreenId> = {
  '/': 'home', [offlinePath]: 'home', '/plan': 'plan', '/daily': 'daily', '/daily/break-fast': 'daily', '/devices': 'devices',
};

// The service worker answers every address with this one page, so the address in the browser decides what it shows.
function useAddress() {
  usePathname(); // Renders again after the address changes.
  return useSyncExternalStore(() => () => undefined, () => window.location.pathname, () => null);
}

// Moves between the saved pages without the network. The language link still needs the page in the other language.
function useOfflineLinks() {
  useEffect(() => {
    function open(event: MouseEvent) {
      const link = event.target instanceof Element ? event.target.closest('a') : null;
      if (!link || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      if (link.origin !== window.location.origin || (link.hash && link.pathname === window.location.pathname)) return;
      event.preventDefault();
      event.stopPropagation();
      if (link.search) window.location.assign(link.href);
      else if (link.pathname !== window.location.pathname) {
        window.history.pushState(null, '', link.pathname);
        window.scrollTo(0, 0);
      }
    }
    document.addEventListener('click', open, true);
    return () => document.removeEventListener('click', open, true);
  }, []);
}

const checkMs = 15_000;

// Opens the real page when the server answers. Doses go first, so that page already has them. The first check waits,
// because this screen also replaces a page that was too slow.
function useReturnOnline(lang: ShellLanguage) {
  useEffect(() => {
    let checking = false;
    async function check() {
      if (checking || document.visibilityState !== 'visible') return;
      checking = true;
      const online = await fetch('/api/clock', { cache: 'no-store', signal: AbortSignal.timeout(5_000) })
        .then(({ ok }) => ok, () => false);
      if (online) {
        await sendUnsentDoses();
        if (entryPath(window.location.pathname) === offlinePath) window.location.replace(screenHref('home', lang));
        else window.location.reload();
      }
      checking = false;
    }
    const timer = window.setInterval(check, checkMs);
    window.addEventListener('online', check);
    document.addEventListener('visibilitychange', check);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('online', check);
      document.removeEventListener('visibilitychange', check);
    };
  }, [lang]);
}

function OfflineDoses({ lang, saved, active }: { lang: ShellLanguage; saved: SavedPlan; active: PatientPlan }) {
  const { time } = usePlanClock();
  // A phone that never learned the server's time still lists the doses of its own day. The list then asks for each time.
  const at = time ?? (appClock.isSynced() ? null : now());
  const day = at && new Date(at).setSeconds(0, 0);
  const [doses, setDoses] = useState<DailyDose[] | null>();
  useEffect(() => {
    if (!day) return;
    let current = true;
    void dailyDoses(saved.plan, active, new Date(day)).then((planned) => {
      if (current) setDoses(planned && withLogs(planned, saved.logs));
    });
    return () => { current = false; };
  }, [active, day, saved]);
  if (!day || doses === undefined) return <PlanSkeleton lang={lang} />;
  const { city, patientId } = saved.plan;
  const known = saved.logsAt && localDay(new Date(saved.logsAt), city) === localDay(new Date(day), city);
  return <>
    {!known && <p role="status" className="flex items-start gap-3 rounded-panel border border-amber-ink bg-amber-surface p-4 text-body text-amber-ink">
      <TriangleAlert size={22} aria-hidden="true" className="mt-1 shrink-0" />{offlineCopy[lang].unknown}
    </p>}
    <DailyDoses lang={lang} patientId={patientId} doses={doses} />
  </>;
}

function SavedNotice({ lang, saved, screen }: { lang: ShellLanguage; saved: SavedPlan; screen?: ScreenId }) {
  const copy = offlineCopy[lang];
  return <section aria-labelledby="offline-heading" className="flex items-start gap-3 rounded-panel bg-amber-surface p-4 text-body text-amber-ink">
    <WifiOff size={22} aria-hidden="true" className="mt-1 shrink-0" />
    <div className="space-y-1">
      <h2 id="offline-heading" className="font-bold">{pageTitles[offlinePath][lang]}</h2>
      <p>{copy.saved.replace('{when}', dayAndTime(Date.parse(saved.savedAt), lang))}</p>
      {saved.plan.active && screen !== 'plan' && <p>{copy.doses}</p>}
      {saved.plan.active && screen === 'home' && <p>{copy.reminders}</p>}
    </div>
  </section>;
}

export function OfflineScreen({ lang }: { lang: ShellLanguage }) {
  const copy = offlineCopy[lang];
  const address = useAddress();
  const path = address === null ? null : entryPath(address);
  const [saved, setSaved] = useState<SavedPlan | null>();
  useOfflineLinks();
  useReturnOnline(lang);
  useEffect(() => {
    restoreClockCorrection();
    const read = () => { void readSavedPlan().then(setSaved, () => setSaved(null)); };
    read();
    // A dose the server accepted moves from the unsent doses to the saved plan.
    const sent = ({ data }: MessageEvent) => { if (data?.kind === 'doses-sent') read(); };
    navigator.serviceWorker?.addEventListener('message', sent);
    return () => navigator.serviceWorker?.removeEventListener('message', sent);
  }, []);
  const publish = useContext(PageNotificationPlan);
  useLayoutEffect(() => {
    if (!saved) return;
    publish(saved.plan);
    return () => publish(null);
  }, [publish, saved]);

  const screen = path === null ? 'home' : pages[path];
  const active = saved?.plan.active;
  const retry = <Button className="text-body" onClick={() => window.location.reload()}>{copy.retry}</Button>;
  let content: ReactNode;
  if (path === '/daily/break-fast') {
    content = <><BreakFastGuide lang={lang} /><ReligiousGuidance lang={lang} open /></>;
  } else if (path !== null && (!screen || screen === 'devices')) {
    content = <Notice Icon={WifiOff} action={<div className="flex flex-wrap justify-center gap-3">
      {retry}
      <Link href={screenHref('home', lang)} prefetch={false}
        className={buttonVariants({ variant: 'inverse', className: 'border border-line text-body' })}>{copy.home}</Link>
    </div>}>{copy.needsInternet}</Notice>;
  } else if (path === null || saved === undefined) {
    content = <PlanSkeleton lang={lang} countdown={screen === 'home'} />;
  } else {
    content = <>
      {saved ? <SavedNotice lang={lang} saved={saved} screen={screen} /> : <Notice Icon={WifiOff} action={retry}>{copy.noPlan}</Notice>}
      {saved && <RefusedDoses lang={lang} patientId={saved.plan.patientId} />}
      {saved && !active && <Notice Icon={ClipboardList}>{copy.noActivePlan}</Notice>}
      {saved && active && screen === 'home' && <>
        <PatientCountdown active={active} city={saved.plan.city} lang={lang} fake={saved.plan.fake} />
        <Link href={screenHref('daily', lang)} prefetch={false}
          className={buttonVariants({ variant: 'inverse', className: 'w-full border border-line text-body' })}>
          <ListChecks size={21} aria-hidden="true" className="shrink-0" />{shellCopy[lang].logDoses}
        </Link>
      </>}
      {saved && active && screen === 'plan' &&
        <DayView plan={active} city={saved.plan.city} lang={lang} fake={saved.plan.fake} />}
      {saved && active && screen === 'daily' && <>
        <OfflineDoses lang={lang} saved={saved} active={active} />
        <p className="text-body text-muted-ink">{copy.checkIn}</p>
      </>}
      {screen !== 'plan' && <FastingHelpRow lang={lang} />}
    </>;
  }

  const titles: Partial<Record<ScreenId, ReactNode>> = {
    home: shellCopy[lang].today, plan: shellCopy[lang].screens.plan,
    daily: <Message id="daily-use.title" lang={lang} params={{}} />, devices: shellCopy[lang].screens.devices,
  };
  const other = lang === 'en' ? 'ar' : 'en';
  return <ShellFrame lang={lang} screen={screen ?? 'home'} helpPage={path === '/daily/break-fast'}
    alternateHref={(other === 'ar' ? '/ar' : '') + (path === null || path === '/' ? '' : path) || '/'}>
    <div className="space-y-5">
      {path !== '/daily/break-fast' && <PageHeader lang={lang} title={screen ? titles[screen] : pageTitles[offlinePath][lang]}
        fake={screen && saved?.plan.fake}
        intro={screen === 'home' && active && saved &&
          <ScheduleDate plan={active} city={saved.plan.city} fake={saved.plan.fake} lang={lang} />} />}
      {content}
    </div>
  </ShellFrame>;
}
