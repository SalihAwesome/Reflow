import { notFound } from 'next/navigation';
import { NotificationOptIn } from '../../components/patient-plan/notifications';
import { SafetyLink } from '../../components/daily-use/guide';
import { PatientCountdown } from '../../components/patient-plan/countdown';
import { PlanUpdates } from '../../components/patient-plan/runtime';
import { PatientPlanNotice } from '../../components/patient-plan/state';
import { PlanTracker } from '../../components/patient-plan/tracker';
import { RamadanHome } from '../../components/ramadan/home';
import { ShellFrame } from '../../components/shell/frame';
import { StatusTag } from '../../components/shell/status-tag';
import { TourLaunch } from '../../components/tour/launch';
import { loadScanIntake, loadWaitingCase } from '../../lib/intake/server';
import { canScan } from '../../lib/onboarding/model';
import { loadOnboarding } from '../../lib/onboarding/server';
import { planProgress } from '../../lib/patient-plan/progress';
import { loadPatientPlan } from '../../lib/patient-plan/server';
import { shellCopy } from '../../lib/shell/copy';
import { isShellLanguage } from '../../lib/shell/routes';

export default async function HomePage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isShellLanguage(lang)) notFound();
  const state = await loadPatientPlan();
  const plan = state.kind === 'ready' ? state.plan : null;
  const onboarding = !plan?.active && state.kind !== 'sign-in' ? await loadOnboarding() : null;
  const signedIn = state.kind === 'ready' || onboarding?.kind === 'ready';
  const [waiting, scan] = await Promise.all([
    signedIn && !plan?.active && !plan?.approved ? loadWaitingCase() : null,
    !plan?.active && onboarding && canScan(onboarding) ? loadScanIntake() : null,
  ]);
  const progress = signedIn ? planProgress({ onboarding, scan, waiting, plan: state }) : null;
  const signedOut = state.kind === 'sign-in' || onboarding?.kind === 'sign-in';
  const notice = state.kind !== 'ready' ? state.kind
    : plan?.approved ? 'approved' : waiting?.kind === 'ready' ? 'waiting'
      : waiting?.kind === 'unavailable' ? 'unavailable' : 'empty';

  return <ShellFrame lang={lang} screen="home">
    {state.kind === 'ready' && <PlanUpdates />}
    {signedIn ? <TourLaunch key="patient" id="patient" lang={lang} />
      : signedOut && <TourLaunch key="welcome" id="welcome" lang={lang} />}
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h1 data-tour="home-title" className="text-title font-semibold">{shellCopy[lang].brand}</h1>
        {(plan?.fake || (onboarding?.kind === 'ready' && onboarding.fake)) && <StatusTag lang={lang} kind="fake" />}
      </header>
      {plan?.active ? <PatientCountdown active={plan.active} city={plan.city} lang={lang} fake={plan.fake}>
        <SafetyLink lang={lang} />
      </PatientCountdown> : <>
        {progress && <PlanTracker lang={lang} progress={progress} />}
        <SafetyLink lang={lang} />
      </>}
      <RamadanHome lang={lang} period={plan?.ramadan ?? null} active={plan?.active ?? null}
        approved={plan?.approved ?? null} waiting={notice === 'waiting'}>
        {(!signedIn || (plan?.active && plan.approved)) &&
          <PatientPlanNotice lang={lang} localScreen="home" state={signedOut ? 'sign-in' : notice} />}
      </RamadanHome>
      {plan && <NotificationOptIn lang={lang} />}
    </div>
  </ShellFrame>;
}
