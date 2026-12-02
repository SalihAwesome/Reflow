import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, CalendarCheck, ChevronDown, CircleAlert, FileClock } from 'lucide-react';
import { NormalScheduleForm } from '../../../../components/ramadan/switch-back';
import { PharmacyFigures, ReportPeriod } from '../../../../components/ramadan/reports';
import { ShellFrame } from '../../../../components/shell/frame';
import { StatusTag } from '../../../../components/shell/status-tag';
import { buttonVariants } from '../../../../components/ui/button';
import { Message } from '../../../../lib/messages';
import { monitorMarkup } from '../../../../lib/monitoring/copy';
import { loadRamadanReports } from '../../../../lib/ramadan/server';
import { cn } from '../../../../lib/utils';
import { isShellLanguage, reportsHref, screenHref } from '../../../../lib/shell/routes';

const headerCell = 'sticky top-0 z-1 border-b border-line bg-canvas px-3 py-2 align-bottom text-caption font-semibold text-muted-ink sm:px-4';
const figures = ['taken', 'notTaken', 'alerts'] as const;
const figureLabels = { taken: 'ramadan.taken', notTaken: 'ramadan.not-taken', alerts: 'ramadan.alerts' } as const;

export default async function ReportsPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isShellLanguage(lang)) notFound();
  const state = await loadRamadanReports();
  const other = lang === 'en' ? 'ar' : 'en';
  const count = new Intl.NumberFormat(lang, { numberingSystem: lang === 'ar' ? 'arab' : 'latn' });
  return <ShellFrame lang={lang} screen="console" consoleTour={state.kind === 'ready'} consoleSubpage={{ alternateHref: reportsHref(other) }}>
    <header className="mb-5 space-y-1">
      <Link href={screenHref('console', lang)} className="inline-flex min-h-tap items-center gap-2 text-ui font-semibold text-brand hover:underline hover:underline-offset-4 md:hidden">
        <ArrowLeft size={19} aria-hidden="true" className="directional-icon shrink-0" />
        <Message id="ramadan.review-queue" lang={lang} params={{}} />
      </Link>
      <div className="flex min-h-tap items-center">
        <h1 className="text-title font-semibold"><Message id="ramadan.reports" lang={lang} params={{}} /></h1>
      </div>
    </header>
    {state.kind !== 'ready' ? <section className="grid max-w-patient gap-4 rounded-panel border border-line bg-surface p-5">
      <p role={state.kind === 'error' ? 'alert' : undefined} className={cn('flex items-start gap-3 text-ui',
        state.kind === 'error' ? 'text-red-ink' : 'text-muted-ink')}>
        <CircleAlert size={20} aria-hidden="true" className="mt-0.5 shrink-0" />
        <Message id={state.kind === 'error' ? 'ramadan.report-error' : 'ramadan.sign-in'} lang={lang} params={{}} />
      </p>
      <Link href={state.kind === 'error' ? reportsHref(lang) : screenHref('console', lang)}
        className={buttonVariants({ className: 'justify-self-start' })}>
        <Message id={state.kind === 'error' ? 'ramadan.retry' : 'ramadan.review-queue'} lang={lang} params={{}} />
      </Link>
    </section> : <div className="space-y-6">
      <PharmacyFigures lang={lang} metrics={state.metrics} />
      <section aria-labelledby="patient-summaries" className="overflow-clip rounded-panel border border-line bg-surface">
        <h2 id="patient-summaries" className="border-b border-line px-4 py-3 text-section font-semibold sm:px-5"><Message id="ramadan.patient-list" lang={lang} params={{}} /></h2>
        {state.patients.length === 0 ? <p className="flex items-start gap-3 px-4 py-8 text-ui text-muted-ink sm:px-5">
          <FileClock size={22} strokeWidth={1.75} aria-hidden="true" className="mt-0.5 shrink-0" />
          <Message id="ramadan.no-summaries" lang={lang} params={{}} />
        </p> : <table className="w-full border-collapse text-start">
          <thead>
            <tr>
              <th scope="col" className={cn(headerCell, 'text-start sm:ps-5')}>{monitorMarkup[lang].patient}</th>
              {figures.map((figure) => <th key={figure} scope="col" className={cn(headerCell, 'w-1/6 text-end last:sm:pe-5')}>
                <Message id={figureLabels[figure]} lang={lang} params={{}} />
              </th>)}
            </tr>
          </thead>
          {state.patients.map((patient) => {
            const switchBack = patient.versionId !== null && patient.medicines.length > 0;
            return <tbody key={patient.id} className="border-t border-line first-of-type:border-t-0">
              <tr className="align-top">
                <th scope="row" className={cn('px-3 pt-3 text-start font-normal sm:ps-5', switchBack ? 'pb-2' : 'pb-3')}>
                  <p className="text-body font-semibold"><bdi className="wrap-anywhere">{patient.name}</bdi></p>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <ReportPeriod lang={lang} firstDay={patient.firstDay} lastDay={patient.lastDay} />
                    {patient.fake && <StatusTag lang={lang} kind="fake" />}
                  </div>
                </th>
                {figures.map((figure) => <td key={figure} className="board-figures px-3 pt-3 text-end text-section font-semibold sm:px-4 last:sm:pe-5">
                  {count.format(patient.summary[figure])}
                </td>)}
              </tr>
              {switchBack && patient.versionId && <tr>
                <td colSpan={4} className="px-3 pb-3 sm:px-5">
                  <details className="group">
                    <summary className={buttonVariants({ variant: 'outline', className: 'list-none gap-2 px-3' })}>
                      <CalendarCheck size={18} aria-hidden="true" className="shrink-0 text-brand" />
                      <Message id="ramadan.switch" lang={lang} params={{}} />
                      <ChevronDown size={18} aria-hidden="true" className="shrink-0 text-muted-ink transition-transform group-open:rotate-180 motion-reduce:transition-none" />
                    </summary>
                    <div className="max-w-3xl">
                      <NormalScheduleForm key={patient.versionId} lang={lang}
                        versionId={patient.versionId} medicines={patient.medicines} />
                    </div>
                  </details>
                </td>
              </tr>}
            </tbody>;
          })}
        </table>}
      </section>
    </div>}
  </ShellFrame>;
}
