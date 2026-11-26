import { notFound } from 'next/navigation';
import { NotificationOptIn } from '../../components/patient-plan/notifications';
import { SafetyLink } from '../../components/daily-use/guide';
import { PatientCountdown } from '../../components/patient-plan/countdown';
import { PlanUpdates } from '../../components/patient-plan/runtime';
import { PatientPlanNotice } from '../../components/patient-plan/state';
import { RamadanHome } from '../../components/ramadan/home';
import { ShellFrame } from '../../components/shell/frame';
import { StatusTag } from '../../components/shell/status-tag';
import { loadWaitingCase } from '../../lib/intake/server';
import { loadPatientPlan } from '../../lib/patient-plan/server';
import { shellCopy } from '../../lib/shell/copy';
import { isShellLanguage } from '../../lib/shell/routes';

export default async function HomePage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isShellLanguage(lang)) notFound();
  const state = await loadPatientPlan();
  const plan = state.kind === 'ready' ? state.plan : null;
  const waiting = plan && !plan.active && !plan.approved ? await loadWaitingCase() : null;
  const notice = state.kind !== 'ready' ? state.kind
    : plan?.approved ? 'approved' : waiting?.kind === 'ready' ? 'waiting'
      : waiting?.kind === 'unavailable' ? 'unavailable' : 'empty';

  return <ShellFrame lang={lang} screen="home">
    {state.kind === 'ready' && <PlanUpdates />}
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-title font-bold">{shellCopy[lang].brand}</h1>
        {plan?.fake && <StatusTag lang={lang} kind="fake" />}
      </header>
      {plan?.active && <PatientCountdown active={plan.active} city={plan.city} lang={lang} />}
      <SafetyLink lang={lang} />
      <RamadanHome lang={lang} period={plan?.ramadan ?? null} active={plan?.active ?? null}
        approved={plan?.approved ?? null} waiting={notice === 'waiting'}>
        {(!plan?.active || plan.approved) && <PatientPlanNotice lang={lang} localScreen="home" state={notice} />}
      </RamadanHome>
      {plan && <NotificationOptIn lang={lang} />}
    </div>
  </ShellFrame>;
}
