import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronRight, History, ListChecks, RefreshCw } from 'lucide-react';
import { DailyCheckIn } from '../../../components/daily-use/check-in';
import { DailyDoses } from '../../../components/daily-use/doses';
import { FastingHelpRow, ReligiousGuidance } from '../../../components/daily-use/guide';
import { RefusedDoses } from '../../../components/offline/unsent-doses';
import { PlanUpdates } from '../../../components/patient-plan/runtime';
import { ShellFrame } from '../../../components/shell/frame';
import { Notice } from '../../../components/shell/notice';
import { PageHeader } from '../../../components/shell/page-header';
import { buttonVariants } from '../../../components/ui/button';
import { requireRole } from '../../../lib/accounts/server';
import { glucoseCheckpoints } from '../../../lib/daily-use/safety';
import { historyCopy } from '../../../lib/daily-use/history-copy';
import { needsGlucoseChecks, readDailyDetails } from '../../../lib/daily-use/server';
import { Message } from '../../../lib/messages';
import { recordedLogs } from '../../../lib/daily-use/history';
import { notificationPlan } from '../../../lib/notifications/model';
import { loadPatientPlan } from '../../../lib/patient-plan/server';
import { historyHref, isShellLanguage, screenHref } from '../../../lib/shell/routes';
import { pageMetadata } from '../../../lib/shell/page-metadata';

export const generateMetadata = pageMetadata('/daily');

export default async function DailyPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isShellLanguage(lang)) notFound();
  const state = await loadPatientPlan();
  if (state.kind !== 'ready') await requireRole(lang, 'daily');
  const plan = state.kind === 'ready' ? state.plan : null;
  const active = plan?.active;
  const details = plan && active && await readDailyDetails(active, plan).catch(() => null);
  const openAlert = details?.openAlert ?? null;
  const unavailable = state.kind === 'unavailable' || state.kind === 'sign-in' || (active && !details);

  const noPlan = unavailable ? { Icon: RefreshCw, message: 'daily-use.error', screen: 'daily', action: 'patient-plan.retry' } as const
    : plan?.approved ? { Icon: ListChecks, message: 'daily-use.no-active-plan', screen: 'plan', action: 'patient-plan.review-new' } as const
      : { Icon: ListChecks, message: 'daily-use.no-active-plan', screen: 'home', action: 'patient-plan.home' } as const;
  const doses = details ? <DailyDoses lang={lang} patientId={plan!.patientId} doses={details.doses} />
    : <Notice Icon={noPlan.Icon} alert={!!unavailable} action={
      <Link href={screenHref(noPlan.screen, lang)} className={buttonVariants({ className: 'text-body' })} prefetch={false}>
        <Message id={noPlan.action} lang={lang} params={{}} />
      </Link>
    }><Message id={noPlan.message} lang={lang} params={{}} /></Notice>;

  return <ShellFrame lang={lang} screen="daily">
    {plan && <PlanUpdates plan={notificationPlan(plan)} logs={recordedLogs(details)} />}
    <div className="space-y-6">
      <PageHeader lang={lang} title={<Message id="daily-use.title" lang={lang} params={{}} />} fake={plan?.fake} />
      {plan && <RefusedDoses lang={lang} patientId={plan.patientId} />}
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
      {plan && <Link href={historyHref(lang)} prefetch={false}
        className="press-feedback flex min-h-tap items-center gap-3 rounded-panel border border-line bg-surface px-4 py-3 text-body hover:bg-brand-soft active:bg-brand-soft">
        <History size={24} aria-hidden="true" className="shrink-0 text-brand" />
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">{historyCopy[lang].link}</span>
          <span className="block text-muted-ink">{historyCopy[lang].linkHelp}</span>
        </span>
        <ChevronRight size={20} aria-hidden="true" className="directional-icon shrink-0 text-brand" />
      </Link>}
      <ReligiousGuidance lang={lang} />
    </div>
  </ShellFrame>;
}
