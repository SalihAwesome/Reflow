import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ConsoleForbidden } from '../../../../components/console-review/forbidden';
import { NormalScheduleForm } from '../../../../components/ramadan/switch-back';
import { PharmacyFigures, ReportPeriod, SummaryFigures } from '../../../../components/ramadan/reports';
import { ShellFrame } from '../../../../components/shell/frame';
import { StatusTag } from '../../../../components/shell/status-tag';
import { buttonVariants } from '../../../../components/ui/button';
import { Message } from '../../../../lib/messages';
import { loadRamadanReports } from '../../../../lib/ramadan/server';
import { isShellLanguage, reportsHref, screenHref } from '../../../../lib/shell/routes';

export default async function ReportsPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isShellLanguage(lang)) notFound();
  const state = await loadRamadanReports();
  const other = lang === 'en' ? 'ar' : 'en';
  return <ShellFrame lang={lang} screen="console" consoleTour={state.kind === 'ready'} consoleSignOut={state.kind === 'ready'}
    consoleSubpage={{ alternateHref: reportsHref(other) }}>
    <header className="mb-5 space-y-1">
      <Link href={screenHref('console', lang)} className="inline-flex min-h-tap items-center text-ui font-semibold text-brand underline underline-offset-4 md:hidden">
        <Message id="ramadan.review-queue" lang={lang} params={{}} />
      </Link>
      <h1 className="text-title font-bold"><Message id="ramadan.reports" lang={lang} params={{}} /></h1>
    </header>
    {state.kind === 'forbidden' ? <ConsoleForbidden lang={lang} />
      : state.kind !== 'ready' ? <section className="space-y-3 rounded-panel border border-line bg-surface p-4">
      <p role={state.kind === 'error' ? 'alert' : undefined} className="text-ui text-muted-ink">
        <Message id={state.kind === 'error' ? 'ramadan.report-error' : 'ramadan.sign-in'} lang={lang} params={{}} />
      </p>
      <Link href={state.kind === 'error' ? reportsHref(lang) : screenHref('console', lang)}
        className={buttonVariants()}>
        <Message id={state.kind === 'error' ? 'ramadan.retry' : 'ramadan.review-queue'} lang={lang} params={{}} />
      </Link>
    </section> : <div className="space-y-6">
      <PharmacyFigures lang={lang} metrics={state.metrics} />
      <section aria-labelledby="patient-summaries" className="space-y-3">
        <h2 id="patient-summaries" className="text-section font-bold"><Message id="ramadan.patient-list" lang={lang} params={{}} /></h2>
        {state.patients.length === 0 ? <p className="rounded-panel border border-line bg-surface p-4 text-ui text-muted-ink">
          <Message id="ramadan.no-summaries" lang={lang} params={{}} />
        </p> : state.patients.map((patient) => <details key={patient.id}
          className="rounded-panel border border-line bg-surface px-4">
          <summary className="min-h-tap cursor-pointer py-3 text-body font-semibold">
            <bdi className="wrap-anywhere">{patient.name}</bdi>
          </summary>
          <div className="space-y-2 border-t border-line py-3">
            {patient.fake && <StatusTag lang={lang} kind="fake" />}
            <ReportPeriod lang={lang} firstDay={patient.firstDay} lastDay={patient.lastDay} />
            <SummaryFigures lang={lang} summary={patient.summary} />
            {patient.versionId && <NormalScheduleForm key={patient.versionId} lang={lang}
              versionId={patient.versionId} medicines={patient.medicines} />}
          </div>
        </details>)}
      </section>
    </div>}
  </ShellFrame>;
}
