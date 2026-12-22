import { notFound, redirect } from 'next/navigation';
import { CircleHelp, Pill } from 'lucide-react';
import { RiskCard } from '../../../components/intake/risk-card';
import { IntakeRouteState } from '../../../components/intake/route-state';
import { PlanUpdates } from '../../../components/patient-plan/runtime';
import { ShellFrame } from '../../../components/shell/frame';
import { PageHeader } from '../../../components/shell/page-header';
import { requireRole } from '../../../lib/accounts/server';
import { findDrug } from '../../../lib/engine/plan';
import { loadWaitingCase } from '../../../lib/intake/server';
import { notificationPlan } from '../../../lib/notifications/model';
import { loadPatientPlan } from '../../../lib/patient-plan/server';
import { Message } from '../../../lib/messages';
import { productName } from '../../../lib/reading/scan-copy';
import { isShellLanguage, screenHref } from '../../../lib/shell/routes';
import { pageMetadata } from '../../../lib/shell/page-metadata';

export const generateMetadata = pageMetadata('/draft');

export default async function DraftPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isShellLanguage(lang)) notFound();
  const [state, plan] = await Promise.all([loadWaitingCase(), loadPatientPlan()]);
  if (state.kind === 'empty' && plan.kind === 'ready' && (plan.plan.approved || plan.plan.active || plan.plan.reviewHold)) {
    redirect(screenHref('plan', lang));
  }
  if (state.kind !== 'ready') {
    await requireRole(lang, 'draft');
    return <IntakeRouteState lang={lang} screen="draft" state={state.kind === 'sign-in' ? 'unavailable' : state.kind} />;
  }

  return (
    <ShellFrame lang={lang} screen="draft">
      {plan.kind === 'ready' && <PlanUpdates plan={notificationPlan(plan.plan)} />}
      <div className="space-y-5">
        <PageHeader lang={lang} title={<Message id="plan.status.waiting-for-pharmacist" lang={lang} params={{}} />}
          intro={<Message id="plan.status.draft-no-times" lang={lang} params={{}} />}
          fake={plan.kind === 'ready' && plan.plan.fake} />
        <section className="space-y-2">
          <h2 className="text-section font-bold"><Message id="intake.medicines" lang={lang} params={{}} /></h2>
          <ul className="divide-y divide-line rounded-panel border border-line bg-surface">
            {(state.data.medicines ?? state.data.medicineProductIds).map((id, index) => {
              const drug = id && findDrug(id);
              const Icon = drug ? Pill : CircleHelp;
              return (
                <li key={index} className="flex min-h-tap items-center gap-3 px-4 py-2 text-body font-semibold">
                  <Icon size={20} className={drug ? 'shrink-0 text-brand' : 'shrink-0 text-amber-ink'} aria-hidden="true" />
                  {drug ? <bdi className="min-w-0 wrap-anywhere">{productName(drug)}</bdi>
                    : <Message id="intake.unidentified" lang={lang} params={{}} />}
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
