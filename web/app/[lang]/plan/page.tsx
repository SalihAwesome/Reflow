import { notFound } from 'next/navigation';
import { ChatLink } from '../../../components/chat/link';
import { PlanAcceptance } from '../../../components/patient-plan/acceptance';
import { DayView } from '../../../components/patient-plan/day-view';
import { PlanUpdates } from '../../../components/patient-plan/runtime';
import { ChangeMedicines, ChangeNotice, PatientPlanNotice, ReviewHoldNotice, UnsentChangeNotice } from '../../../components/patient-plan/state';
import { ShellFrame } from '../../../components/shell/frame';
import { PageHeader } from '../../../components/shell/page-header';
import { MedicinesLeft } from '../../../components/stock/card';
import { requireRole } from '../../../lib/accounts/server';
import { loadChats } from '../../../lib/chat/server';
import { loadWaitingCase } from '../../../lib/intake/server';
import { notificationPlan } from '../../../lib/notifications/model';
import { loadPatientPlan } from '../../../lib/patient-plan/server';
import { changeUnsent } from '../../../lib/patient-plan/unsent';
import { shellCopy } from '../../../lib/shell/copy';
import { isShellLanguage } from '../../../lib/shell/routes';
import { pageMetadata } from '../../../lib/shell/page-metadata';
import { loadStock } from '../../../lib/stock/server';

export const generateMetadata = pageMetadata('/plan');

export default async function PlanPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isShellLanguage(lang)) notFound();
  const state = await loadPatientPlan();
  if (state.kind !== 'ready') await requireRole(lang, 'plan');
  const plan = state.kind === 'ready' ? state.plan : null;
  const waiting = plan && !plan.approved ? await loadWaitingCase() : null;
  const [chats, stock] = await Promise.all([plan ? loadChats() : null, plan?.active ? loadStock() : null]);
  const unavailable = state.kind === 'unavailable' || state.kind === 'sign-in' || waiting?.kind === 'unavailable';
  const unsent = await changeUnsent(plan, waiting);
  const notice = unavailable ? 'unavailable' : waiting?.kind === 'ready' ? 'waiting' : 'empty';

  return <ShellFrame lang={lang} screen="plan">
    {plan && <PlanUpdates plan={notificationPlan(plan)} />}
    <div className="space-y-5">
      <PageHeader lang={lang} title={shellCopy[lang].screens.plan} fake={plan?.fake} />
      {plan?.reviewHold && <ReviewHoldNotice lang={lang} />}
      {plan?.approved && <PlanAcceptance key={plan.approved.id} plan={plan.approved} active={plan.active} lang={lang} />}
      {plan?.active && waiting?.kind === 'ready' && <ChangeNotice lang={lang} />}
      {unsent && <UnsentChangeNotice lang={lang} />}
      {plan?.active && <DayView plan={plan.active} city={plan.city} lang={lang} fake={plan.fake} />}
      {stock && stock.length > 0 && <MedicinesLeft stock={stock} lang={lang} />}
      {plan && <ChatLink chats={chats} lang={lang} />}
      {plan?.active && waiting?.kind === 'empty' && !plan.reviewHold && <ChangeMedicines lang={lang} />}
      {!plan?.approved && !plan?.active && !plan?.reviewHold && <PatientPlanNotice lang={lang} localScreen="plan" state={notice} />}
    </div>
  </ShellFrame>;
}
