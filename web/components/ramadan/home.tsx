'use client';

import Link from 'next/link';
import { ArrowRight, CalendarClock, Moon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Message } from '../../lib/messages';
import type { PatientPlan } from '../../lib/patient-plan/model';
import type { RamadanPeriod } from '../../lib/ramadan/model';
import { screenHref, type ShellLanguage } from '../../lib/shell/routes';
import { cn } from '../../lib/utils';
import settings from '../../generated/shared/ramadan.json';
import { usePlanClock } from '../patient-plan/runtime';
import { buttonVariants } from '../ui/button';
import { ReportPeriod, SummaryFigures } from './reports';

const msPerWeek = 7 * 86_400_000;
const dohaDate = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Qatar', year: 'numeric', month: '2-digit', day: '2-digit',
});

export function RamadanHome({ lang, period, active, approved, waiting, children }: {
  lang: ShellLanguage;
  period: RamadanPeriod | null;
  active: PatientPlan | null;
  approved: PatientPlan | null;
  waiting: boolean;
  children: ReactNode;
}) {
  const { time } = usePlanClock();
  if (period && (!period.firstDay || !period.lastDay)) return <>
    <p className="flex items-start gap-3 rounded-panel border border-line bg-surface px-4 py-3 text-body text-muted-ink">
      <CalendarClock size={20} strokeWidth={1.75} aria-hidden="true" className="mt-1 shrink-0" />
      <Message id="ramadan.dates-pending" lang={lang} params={{}} />
    </p>
    {children}
  </>;
  if (!time || !period?.firstDay || !period.lastDay) return children;
  const today = dohaDate.format(time);
  const needsPlan = ![active, approved].some((plan) => plan && plan.scheduleKind !== 'normal');
  const showPreparation = needsPlan && today < period.firstDay
    && Date.parse(period.firstDay) - Date.parse(today) <= settings.preparationWeeks.value * msPerWeek;
  const summary = today > period.lastDay ? period.summary : null;
  if (!showPreparation && !summary) return children;

  return <><section aria-labelledby="ramadan-home" className="space-y-4 rounded-panel border border-line bg-surface p-5">
    <div className="space-y-1">
      <h2 id="ramadan-home" className="flex items-center gap-2 text-section font-semibold">
        <Moon size={22} aria-hidden="true" className="shrink-0 text-muted-ink" />
        <Message id={summary ? 'ramadan.summary' : 'ramadan.preparation'} lang={lang} params={{}} />
      </h2>
      {summary && <ReportPeriod lang={lang} firstDay={period.firstDay} lastDay={period.lastDay} />}
    </div>
    {summary ? <>
      <div className="border-y border-line"><SummaryFigures lang={lang} summary={summary} /></div>
      <p className="text-body text-muted-ink"><Message id="ramadan.summary-share" lang={lang} params={{}} /></p>
    </> : <>
      <p className="text-body text-muted-ink"><Message id="ramadan.prepare" lang={lang} params={{}} /></p>
      <Link href={screenHref(waiting ? 'draft' : 'scan', lang)} className={cn(buttonVariants(), 'w-full justify-between text-body')}>
        <Message id={waiting ? "patient-plan.draft" : "ramadan.start-plan"} lang={lang} params={{}} />
        <ArrowRight size={20} aria-hidden="true" className="directional-icon shrink-0" />
      </Link>
    </>}
  </section>
  {!showPreparation && children}</>;
}
