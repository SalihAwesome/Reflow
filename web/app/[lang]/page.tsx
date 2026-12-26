import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronRight, Droplet, ListChecks } from 'lucide-react';
import { ChatLink } from '../../components/chat/link';
import { FastingHelpRow } from '../../components/daily-use/guide';
import { RefusedDoses } from '../../components/offline/unsent-doses';
import { PatientCountdown } from '../../components/patient-plan/countdown';
import { NotificationOptIn } from '../../components/patient-plan/notifications';
import { PlanUpdates } from '../../components/patient-plan/runtime';
import { ChangeNotice, NewPlanNotice, PatientPlanNotice, ReviewHoldNotice, UnsentChangeNotice } from '../../components/patient-plan/state';
import { ScheduleDate } from '../../components/patient-plan/today';
import { PlanTracker } from '../../components/patient-plan/tracker';
import { RamadanHome } from '../../components/ramadan/home';
import { ShellFrame } from '../../components/shell/frame';
import { PageHeader } from '../../components/shell/page-header';
import { SessionStarted } from '../../components/shell/session-started';
import { StartPage } from '../../components/shell/start';
import { StockWarning } from '../../components/stock/warning';
import { TourLaunch } from '../../components/tour/launch';
import { demoSignInEnabled, requireRole } from '../../lib/accounts/server';
import { loadChats } from '../../lib/chat/server';
import { recordedLogs } from '../../lib/daily-use/history';
import { readDailyDetails } from '../../lib/daily-use/server';
import { loadScanIntake, loadWaitingCase } from '../../lib/intake/server';
import { notificationPlan } from '../../lib/notifications/model';
import { vapidPublicKey } from '../../lib/notifications/server';
import { canScan } from '../../lib/onboarding/model';
import { loadOnboarding } from '../../lib/onboarding/server';
import { planProgress } from '../../lib/patient-plan/progress';
import { loadPatientPlan } from '../../lib/patient-plan/server';
import { changeUnsent } from '../../lib/patient-plan/unsent';
import { shellCopy } from '../../lib/shell/copy';
import { isShellLanguage, screenHref, type ShellLanguage } from '../../lib/shell/routes';
import { loadStock } from '../../lib/stock/server';

function LogLinks({ lang }: { lang: ShellLanguage }) {
  const copy = shellCopy[lang];
  return <ul className="grid grid-cols-2 gap-3">
    {([['#daily-doses-heading', ListChecks, copy.logDoses], ['#check-in-heading', Droplet, copy.logFeeling]] as const)
      .map(([anchor, Icon, label]) => <li key={anchor}>
        <Link href={screenHref('daily', lang) + anchor} prefetch={false}
          className="press-feedback flex h-full min-h-tap flex-col gap-3 rounded-panel border border-line bg-surface p-4 text-body font-semibold hover:border-brand active:bg-brand-soft">
          <span className="flex items-center justify-between text-brand">
            <span className="grid size-11 place-items-center rounded-pill bg-brand-soft"><Icon size={23} aria-hidden="true" /></span>
            <ChevronRight size={20} className="directional-icon" aria-hidden="true" />
          </span>
          {label}
        </Link>
      </li>)}
  </ul>;
}

export default async function HomePage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isShellLanguage(lang)) notFound();
  const state = await loadPatientPlan();
  const plan = state.kind === 'ready' ? state.plan : null;
  const [onboarding, waiting, details] = await Promise.all([
    !plan?.active && state.kind !== 'sign-in' ? loadOnboarding() : null,
    !plan?.approved && state.kind !== 'sign-in' ? loadWaitingCase() : null,
    // Home does not show today's records. The phone saves them, so the daily log is right without internet.
    plan?.active ? readDailyDetails(plan.active, plan).catch(() => null) : null,
  ]);
  if (state.kind === 'sign-in' || onboarding?.kind === 'sign-in') return <ShellFrame lang={lang} screen="home" welcome>
    <StartPage lang={lang} demoEnabled={demoSignInEnabled()} />
  </ShellFrame>;

  if (onboarding?.kind === 'forbidden') await requireRole(lang, 'home');
  const signedIn = state.kind === 'ready' || onboarding?.kind === 'ready';
  const scan = waiting?.kind !== 'ready' && onboarding && canScan(onboarding) ? await loadScanIntake() : null;
  const unsent = await changeUnsent(plan, waiting);
  const progress = signedIn ? planProgress({ onboarding, scan, waiting, plan: state }) : null;
  const copy = shellCopy[lang];
  const [chats, stock] = await Promise.all([plan ? loadChats() : null, plan?.active ? loadStock() : null]);

  return <ShellFrame lang={lang} screen="home">
    {plan && <PlanUpdates plan={notificationPlan(plan)} logs={recordedLogs(details)} />}
    {signedIn && <><SessionStarted /><TourLaunch key="patient" id="patient" lang={lang} /></>}
    <div className="space-y-5">
      <PageHeader lang={lang} tour="home-title" title={plan?.active ? copy.today : copy.gettingReady}
        intro={plan?.active && <ScheduleDate plan={plan.active} city={plan.city} fake={plan.fake} lang={lang} />}
        fake={plan?.fake || (onboarding?.kind === 'ready' && onboarding.fake)} />
      {plan && <RefusedDoses lang={lang} patientId={plan.patientId} />}
      {plan?.reviewHold && <ReviewHoldNotice lang={lang} />}
      {plan?.active && plan.approved && <NewPlanNotice lang={lang} />}
      {plan?.active && waiting?.kind === 'ready' && <ChangeNotice lang={lang} />}
      {unsent && <UnsentChangeNotice lang={lang} />}
      {plan?.active && <>
        <PatientCountdown active={plan.active} city={plan.city} lang={lang} fake={plan.fake} />
        <LogLinks lang={lang} />
        {stock && <StockWarning stock={stock} lang={lang} />}
      </>}
      {progress && <PlanTracker lang={lang} progress={progress} />}
      {!signedIn && <PatientPlanNotice lang={lang} localScreen="home" state="unavailable" />}
      {plan && <RamadanHome lang={lang} period={plan.ramadan ?? null} active={plan.active}
        approved={plan.approved} waiting={waiting?.kind === 'ready' || !!plan.reviewHold} />}
      {plan && <ChatLink chats={chats} lang={lang} />}
      <FastingHelpRow lang={lang} />
      {plan && <NotificationOptIn lang={lang} publicKey={vapidPublicKey()} />}
    </div>
  </ShellFrame>;
}
