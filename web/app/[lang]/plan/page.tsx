import { notFound } from 'next/navigation';
import { PlanAcceptance } from '../../../components/patient-plan/acceptance';
import { DayView } from '../../../components/patient-plan/day-view';
import { PlanUpdates } from '../../../components/patient-plan/runtime';
import { PatientPlanNotice } from '../../../components/patient-plan/state';
import { ShellFrame } from '../../../components/shell/frame';
import { StatusTag } from '../../../components/shell/status-tag';
import { loadWaitingCase } from '../../../lib/intake/server';
import { notificationPlan } from '../../../lib/notifications/model';
import { loadPatientPlan } from '../../../lib/patient-plan/server';
import { shellCopy } from '../../../lib/shell/copy';
import { isShellLanguage } from '../../../lib/shell/routes';

export default async function PlanPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isShellLanguage(lang)) notFound();
  const state = await loadPatientPlan();
  const plan = state.kind === 'ready' ? state.plan : null;
  const waiting = plan && !plan.active && !plan.approved ? await loadWaitingCase() : null;
  const notice = state.kind !== 'ready' ? state.kind
    : waiting?.kind === 'ready' ? 'waiting' : waiting?.kind === 'unavailable' ? 'unavailable' : 'empty';

  return <ShellFrame lang={lang} screen="plan">
    {plan && <PlanUpdates plan={notificationPlan(plan)} />}
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-title font-bold">{shellCopy[lang].screens.plan[0]}</h1>
        {plan?.fake && <StatusTag lang={lang} kind="fake" />}
      </header>
      {plan?.approved && <PlanAcceptance key={plan.approved.id} plan={plan.approved} active={!!plan.active} lang={lang} />}
      {plan?.active && <DayView plan={plan.active} city={plan.city} lang={lang} fake={plan.fake} />}
      {!plan?.approved && !plan?.active && <PatientPlanNotice lang={lang} localScreen="plan" state={notice} />}
    </div>
  </ShellFrame>;
}
