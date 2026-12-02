import Link from 'next/link';
import { ListChecks } from 'lucide-react';
import { notFound } from 'next/navigation';
import { DailyCheckIn } from '../../../components/daily-use/check-in';
import { DailyDoses } from '../../../components/daily-use/doses';
import { ReligiousGuidance, SafetyLink } from '../../../components/daily-use/guide';
import { PlanUpdates } from '../../../components/patient-plan/runtime';
import { ShellFrame } from '../../../components/shell/frame';
import { StatusTag } from '../../../components/shell/status-tag';
import { buttonVariants } from '../../../components/ui/button';
import { glucoseCheckpoints } from '../../../lib/daily-use/safety';
import { needsGlucoseChecks, readDailyDetails } from '../../../lib/daily-use/server';
import { Message } from '../../../lib/messages';
import { loadPatientPlan } from '../../../lib/patient-plan/server';
import { isShellLanguage, screenHref } from '../../../lib/shell/routes';
import { cn } from '../../../lib/utils';

export default async function DailyPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isShellLanguage(lang)) notFound();
  const state = await loadPatientPlan();
  const plan = state.kind === 'ready' ? state.plan : null;
  const active = plan?.active;
  const details = plan && active && await readDailyDetails(active, plan.city).catch(() => null);
  const openAlert = details?.openAlert ?? null;
  const unavailable = state.kind === 'unavailable' || (active && !details);

  return <ShellFrame lang={lang} screen="daily">
    {plan && <PlanUpdates />}
    <div className="space-y-8">
      <div className="space-y-4">
        <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <h1 className="text-title font-semibold"><Message id="daily-use.title" lang={lang} params={{}} /></h1>
          {plan?.fake && <StatusTag lang={lang} kind="fake" />}
        </header>
        {!openAlert && <SafetyLink lang={lang} />}
      </div>
      {active && <>
        <DailyCheckIn key={openAlert ?? 'check-in'} lang={lang} openAlert={openAlert} />
        {needsGlucoseChecks(active.lines.map(({ productId }) => productId)) && <section className="space-y-3" aria-labelledby="glucose-checks-heading">
          <div className="space-y-1">
            <h2 id="glucose-checks-heading" className="flex items-center gap-2 text-section font-semibold">
              <ListChecks size={22} aria-hidden="true" className="text-muted-ink" />
              <Message id="daily-use.checks" lang={lang} params={{}} />
            </h2>
            <p className="text-body text-muted-ink"><Message id="daily-use.check-help" lang={lang} params={{}} /></p>
          </div>
          <ul className="divide-y divide-line overflow-hidden rounded-panel border border-line bg-surface">
            {glucoseCheckpoints.map((point) => <li key={point} className="px-4 py-3 text-body">
              <Message id={'daily-use.check.' + point} lang={lang} params={{}} />
            </li>)}
          </ul>
        </section>}
      </>}
      {details ? <DailyDoses lang={lang} doses={details.doses} /> : <section className="space-y-4 rounded-panel border border-line bg-surface p-5">
        <p role={unavailable ? 'alert' : undefined} className="text-body text-muted-ink">
          <Message id={unavailable ? 'daily-use.error' : state.kind === 'sign-in' ? 'daily-use.signin' : 'daily-use.no-active-plan'} lang={lang} params={{}} />
        </p>
        <Link href={screenHref(unavailable ? 'daily' : state.kind === 'sign-in' ? 'profile' : 'plan', lang)}
          className={cn(buttonVariants(), 'w-full text-body compact:w-auto')} prefetch={false}>
          <Message id={unavailable ? 'patient-plan.retry' : state.kind === 'sign-in' ? 'patient-plan.profile' : 'patient-plan.review-new'} lang={lang} params={{}} />
        </Link>
      </section>}
      <ReligiousGuidance lang={lang} />
    </div>
  </ShellFrame>;
}
