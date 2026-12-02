import Image from 'next/image';
import { notFound, redirect } from 'next/navigation';
import { Clock, Package } from 'lucide-react';
import { RiskCard } from '../../../components/intake/risk-card';
import { IntakeRouteState } from '../../../components/intake/route-state';
import { PlanUpdates } from '../../../components/patient-plan/runtime';
import { ShellFrame } from '../../../components/shell/frame';
import { findDrug } from '../../../lib/engine/plan';
import { loadWaitingCase } from '../../../lib/intake/server';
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
      {plan.kind === 'ready' && <PlanUpdates />}
      <div className="space-y-5">
        <header className="space-y-2">
          <h1 className="text-title font-semibold"><Message id="plan.status.waiting-for-pharmacist" lang={lang} params={{}} /></h1>
          <p className="flex items-start gap-2 text-body text-muted-ink">
            <Clock size={20} aria-hidden="true" className="mt-1 shrink-0 text-amber-ink" />
            <Message id="plan.status.draft-no-times" lang={lang} params={{}} />
          </p>
        </header>
        <section className="space-y-3 pt-3">
          <h2 className="text-section font-semibold"><Message id="intake.medicines" lang={lang} params={{}} /></h2>
          <ul className="divide-y divide-line overflow-hidden rounded-panel border border-line bg-surface">
            {state.data.medicineProductIds.map((id, index) => {
              const drug = findDrug(id);
              const photo = drug?.photo.value;
              return (
                <li key={index} className="flex items-center gap-3 px-4 py-3 text-body font-semibold">
                  {photo && /^[^/\\]+\.jpe?g$/i.test(photo)
                    ? <Image unoptimized src={'/boxes/' + encodeURIComponent(photo)} alt="" width={48} height={48}
                        className="size-12 shrink-0 rounded-control border border-line bg-paper object-contain" />
                    : <span className="grid size-12 shrink-0 place-items-center rounded-control border border-line bg-canvas text-muted-ink">
                        <Package size={22} strokeWidth={1.75} aria-hidden="true" />
                      </span>}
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
