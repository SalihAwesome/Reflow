import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ListChecks, RefreshCw, UserRound } from 'lucide-react';
import { DailyCheckIn } from '../../../components/daily-use/check-in';
import { DailyDoses } from '../../../components/daily-use/doses';
import { FastingHelpRow, ReligiousGuidance } from '../../../components/daily-use/guide';
import { PlanUpdates } from '../../../components/patient-plan/runtime';
import { ShellFrame } from '../../../components/shell/frame';
import { Notice } from '../../../components/shell/notice';
import { PageHeader } from '../../../components/shell/page-header';
import { buttonVariants } from '../../../components/ui/button';
import { glucoseCheckpoints } from '../../../lib/daily-use/safety';
import { needsGlucoseChecks, readDailyDetails } from '../../../lib/daily-use/server';
import { Message } from '../../../lib/messages';
import { notificationPlan } from '../../../lib/notifications/model';
import { loadPatientPlan } from '../../../lib/patient-plan/server';
import { isShellLanguage, screenHref } from '../../../lib/shell/routes';

export default async function DailyPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isShellLanguage(lang)) notFound();
  const state = await loadPatientPlan();
  const plan = state.kind === 'ready' ? state.plan : null;
  const active = plan?.active;
  const details = plan && active && await readDailyDetails(active, plan.city).catch(() => null);
  const openAlert = details?.openAlert ?? null;
  const unavailable = state.kind === 'unavailable' || (active && !details);

  const noPlan = state.kind === 'sign-in'
    ? { Icon: UserRound, message: 'daily-use.signin', screen: 'profile', action: 'patient-plan.profile' } as const
    : unavailable ? { Icon: RefreshCw, message: 'daily-use.error', screen: 'daily', action: 'patient-plan.retry' } as const
      : plan?.approved ? { Icon: ListChecks, message: 'daily-use.no-active-plan', screen: 'plan', action: 'patient-plan.review-new' } as const
        : { Icon: ListChecks, message: 'daily-use.no-active-plan', screen: 'home', action: 'patient-plan.home' } as const;
  const doses = details ? <DailyDoses lang={lang} doses={details.doses} />
    : <Notice Icon={noPlan.Icon} alert={!!unavailable} action={
      <Link href={screenHref(noPlan.screen, lang)} className={buttonVariants({ className: 'text-body' })} prefetch={false}>
        <Message id={noPlan.action} lang={lang} params={{}} />
      </Link>
    }><Message id={noPlan.message} lang={lang} params={{}} /></Notice>;

  return <ShellFrame lang={lang} screen="daily">
    {plan && <PlanUpdates plan={notificationPlan(plan)} />}
    <div className="space-y-6">
      <PageHeader lang={lang} title={<Message id="daily-use.title" lang={lang} params={{}} />} fake={plan?.fake} />
      {!openAlert && doses}
      {active && <>
        <DailyCheckIn key={openAlert ?? 'check-in'} lang={lang} openAlert={openAlert} />
        {needsGlucoseChecks(active.lines.map(({ productId }) => productId)) && <section className="space-y-2" aria-labelledby="glucose-checks-heading">
          <h2 id="glucose-checks-heading" className="text-section font-bold"><Message id="daily-use.checks" lang={lang} params={{}} /></h2>
          <p className="text-body text-muted-ink"><Message id="daily-use.check-help" lang={lang} params={{}} /></p>
          <ul className="divide-y divide-line rounded-panel border border-line bg-surface px-4 text-body">
            {glucoseCheckpoints.map((point) => <li key={point} className="py-2"><Message id={'daily-use.check.' + point} lang={lang} params={{}} /></li>)}
          </ul>
        </section>}
      </>}
      {openAlert ? doses : <FastingHelpRow lang={lang} />}
      <ReligiousGuidance lang={lang} />
    </div>
  </ShellFrame>;
}
