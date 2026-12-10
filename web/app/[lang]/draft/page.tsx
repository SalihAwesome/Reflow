import { notFound, redirect } from 'next/navigation';
import { Clock, Pill } from 'lucide-react';
import { RiskCard } from '../../../components/intake/risk-card';
import { IntakeRouteState } from '../../../components/intake/route-state';
import { PlanUpdates } from '../../../components/patient-plan/runtime';
import { ShellFrame } from '../../../components/shell/frame';
import { findDrug } from '../../../lib/engine/plan';
import { loadWaitingCase } from '../../../lib/intake/server';
import { notificationPlan } from '../../../lib/notifications/model';
import { loadPatientPlan } from '../../../lib/patient-plan/server';
import { Message } from '../../../lib/messages';
import { productName } from '../../../lib/reading/scan-copy';
import { isShellLanguage, screenHref } from '../../../lib/shell/routes';

export default async function DraftPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isShellLanguage(lang)) notFound();
  const [state, plan] = await Promise.all([loadWaitingCase(), loadPatientPlan()]);
  if (state.kind === 'empty' && plan.kind === 'ready' && (plan.plan.approved || plan.plan.active)) {
    redirect(screenHref('plan', lang));
  }
  if (state.kind !== 'ready') return <IntakeRouteState lang={lang} screen="draft" state={state.kind} />;

  return (
    <ShellFrame lang={lang} screen="draft">
      {plan.kind === 'ready' && <PlanUpdates plan={notificationPlan(plan.plan)} />}
      <div className="space-y-5">
        <header className="space-y-3">
          <div className="grid size-12 place-items-center rounded-control bg-brand-soft text-brand-deep">
            <Clock size={25} aria-hidden="true" />
          </div>
          <h1 className="text-title font-bold"><Message id="plan.status.waiting-for-pharmacist" lang={lang} params={{}} /></h1>
          <p className="text-body text-muted-ink"><Message id="plan.status.draft-no-times" lang={lang} params={{}} /></p>
        </header>
        <section className="space-y-2">
          <h2 className="text-section font-bold"><Message id="intake.medicines" lang={lang} params={{}} /></h2>
          <ul className="divide-y divide-line rounded-panel border border-line bg-surface">
            {state.data.medicineProductIds.map((id, index) => {
              const drug = findDrug(id);
              return (
                <li key={index} className="flex items-center gap-3 px-4 py-1.5 text-body font-semibold">
                  <Pill size={20} className="shrink-0 text-brand" aria-hidden="true" />
                  <bdi className="min-w-0 wrap-anywhere">{drug ? productName(drug) : id}</bdi>
                </li>
              );
            })}
          </ul>
        </section>
        <RiskCard lang={lang} summary={state.data} />
        {state.data.fastAnyway && state.data.redFlags.length === 0 && (
          <p className="text-body text-muted-ink"><Message id="intake.fastAnywayRecorded" lang={lang} params={{}} /></p>
        )}
      </div>
    </ShellFrame>
  );
}
