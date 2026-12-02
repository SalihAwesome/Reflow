'use client';

import NumberFlow from '@number-flow/react';
import Link from 'next/link';
import { ArrowRight, Clock } from 'lucide-react';
import { motion } from 'motion/react';
import { useMemo, type ReactNode } from 'react';
import { parseUtcTime } from '../../lib/contracts';
import { Message } from '../../lib/messages';
import type { PatientPlan } from '../../lib/patient-plan/model';
import { buildPatientDay, nextPatientDose, patientScheduleTime, type ScheduledDose } from '../../lib/patient-plan/schedule';
import { shellCopy } from '../../lib/shell/copy';
import { cn } from '../../lib/utils';
import { screenHref, type ShellLanguage } from '../../lib/shell/routes';
import { buttonVariants } from '../ui/button';
import { easeOut, StaggeredItem, useReducedMotion } from '../ui/motion';
import { DoseQuantity, patientSlots } from './day-view';
import { usePlanClock } from './runtime';
import { PlanSkeleton } from './skeleton';

const digitTiming = { duration: 220, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' };

function RemainingTime({ minutes, lang }: { minutes: number; lang: ShellLanguage }) {
  const hours = Math.floor(minutes / 60);
  const remaining = minutes % 60;
  const label = hours
    ? <Message id="countdown.in-hours-minutes" lang={lang} params={{ hours, minutes: remaining }} />
    : <Message id="countdown.in-minutes" lang={lang} params={{ minutes: remaining }} />;
  const reduced = useReducedMotion();
  // NumberFlow parses each digit as ASCII, so Arabic shows the reviewed sentence and fades it in on change.
  if (lang === 'ar') return <p className="board-figures text-countdown font-semibold text-board-ink">
    <motion.span key={minutes} className="motion-transform inline-block"
      initial={reduced ? false : { opacity: 0.55, y: 6 }} animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: easeOut }}>{label}</motion.span>
  </p>;
  const unit = (value: number, unit: 'hour' | 'minute') => <NumberFlow value={value} locales={lang}
    animated={!reduced} transformTiming={digitTiming} opacityTiming={digitTiming}
    format={{ style: 'unit', unitDisplay: 'narrow', unit }} />;
  return (
    <p className="board-figures text-countdown font-semibold tabular-nums text-board-ink">
      <span className="sr-only">{label}</span>
      <span aria-hidden="true" className="flex flex-wrap items-baseline gap-x-3">
        {hours > 0 && unit(hours, 'hour')}
        {unit(remaining, 'minute')}
      </span>
    </p>
  );
}

function BoardDate({ at, lang }: { at: Date; lang: ShellLanguage }) {
  const locale = lang === 'ar' ? 'ar-QA' : 'en-GB';
  const gregorian = new Intl.DateTimeFormat(locale, {
    timeZone: 'Asia/Qatar', weekday: 'long', day: 'numeric', month: 'long',
  }).format(at);
  const hijri = new Intl.DateTimeFormat(locale + '-u-ca-islamic-umalqura', {
    timeZone: 'Asia/Qatar', day: 'numeric', month: 'long', year: 'numeric',
  }).format(at);
  return <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-board-line px-5 py-3 text-caption text-board-muted">
    <time dateTime={new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Qatar' }).format(at)} className="font-semibold text-board-ink">{gregorian}</time>
    <span>{hijri}</span>
  </div>;
}

function SlotName({ slot, lang, className }: { slot: ScheduledDose['line']['slot']; lang: ShellLanguage; className?: string }) {
  const entry = patientSlots.find(({ id }) => id === slot);
  const Icon = entry?.Icon ?? Clock;
  return <span className={cn('flex items-center gap-2', className)}>
    <Icon size={20} aria-hidden="true" className="shrink-0" />
    {entry ? <Message id={'plan.slot.' + entry.id} lang={lang} params={{}} />
      : <Message id="patient-plan.fixed" lang={lang} params={{}} />}
  </span>;
}

function DoseClock({ time, lang, className }: { time: number; lang: ShellLanguage; className?: string }) {
  return <span className={cn('board-figures shrink-0 tabular-nums', className)} dir="ltr">
    <Message id="patient-plan.time" lang={lang} params={{ time: parseUtcTime(new Date(time).toISOString()) }} />
  </span>;
}

// Groups today's doses after the lit one into one board row per time.
function laterRows(day: NonNullable<ReturnType<typeof buildPatientDay>>, after: number) {
  const rows = new Map<number, ScheduledDose[]>();
  for (const dose of day.today) {
    if (dose.time <= after) continue;
    rows.set(dose.time, [...(rows.get(dose.time) ?? []), dose]);
  }
  return [...rows.entries()].map(([time, doses]) => ({ time, doses }));
}

export function PatientCountdown({ active, city, lang, fake, children }: {
  active: PatientPlan; city: string; lang: ShellLanguage; fake: boolean; children?: ReactNode;
}) {
  const { time, clockUnavailable } = usePlanClock();
  const at = useMemo(() => time && patientScheduleTime(city, active, time, fake), [active, city, time, fake]);
  const day = useMemo(() => at && buildPatientDay(city, [active], at), [active, at, city]);
  const next = at && nextPatientDose(day, at);
  const isNormal = active.scheduleKind === 'normal';
  const later = day && next && !isNormal ? laterRows(day, next.time) : [];
  const status = clockUnavailable ? 'patient-plan.clock-error' : !day ? 'patient-plan.no-timetable' : 'countdown.none-today';
  const copy = shellCopy[lang];

  return (
    <>
    <section data-tour="next-dose" aria-labelledby="next-dose"
      className="on-board overflow-hidden rounded-panel bg-board text-board-ink shadow-panel">
      {at && <BoardDate at={at} lang={lang} />}
      <div className="space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <h2 id="next-dose" className="text-section font-semibold">
            <Message id="patient-plan.next" lang={lang} params={{}} />
          </h2>
          {next?.slot && <SlotName slot={next.slot} lang={lang} className="text-body font-semibold text-board-muted" />}
        </div>
        {next ? <>
          <div className="flex items-center justify-between gap-4 rounded-control bg-board-raised px-4 py-3">
            <ul className="min-w-0 flex-1 space-y-1 text-body">
              {next.lines.map((line, index) => <StaggeredItem key={line.id} index={index} className="min-w-0">
                <bdi className="block wrap-anywhere font-semibold text-board-ink">{line.name}</bdi>
                <span className="block text-ui text-board-muted"><DoseQuantity line={line} lang={lang} /></span>
              </StaggeredItem>)}
            </ul>
            <DoseClock time={next.time} lang={lang} className="text-board-time font-semibold text-lamp" />
          </div>
          <RemainingTime minutes={next.minutes} lang={lang} />
          <p className="text-ui text-board-muted">
            {isNormal ? <Message id="ramadan.normal-next" lang={lang}
              params={{ time: parseUtcTime(new Date(next.time).toISOString()) }} />
              : <Message id="patient-plan.timetable-unverified" lang={lang} params={{}} />}
          </p>
        </> : !at && !clockUnavailable ? <PlanSkeleton lang={lang} countdown /> : <p className="text-body text-board-muted">
          <Message id={status} lang={lang} params={{}} />
        </p>}
      </div>
      {later.length > 0 && <section aria-labelledby="later-today" className="border-t border-board-line">
        <h3 id="later-today" className="px-5 pt-3 text-caption font-semibold text-board-muted">{copy.laterToday}</h3>
        <ol className="divide-y divide-board-line px-5">
          {later.map((row) => <li key={row.time} className="flex items-center justify-between gap-3 py-3">
            <div className="min-w-0">
              <SlotName slot={row.doses[0].line.slot} lang={lang} className="text-body font-semibold text-board-ink" />
              <p className="wrap-anywhere text-ui text-board-muted">
                {row.doses.map(({ line }, index) => <span key={line.id}>
                  {index > 0 && ' · '}<bdi>{line.name}</bdi>
                </span>)}
              </p>
            </div>
            <DoseClock time={row.time} lang={lang} className="text-time text-board-ink" />
          </li>)}
        </ol>
      </section>}
      <div className={cn('px-5 pb-5', later.length > 0 && 'pt-2')}>
        <Link href={screenHref('plan', lang)}
          className={buttonVariants({ variant: 'inverse', className: 'w-full justify-between text-body' })}>
          <Message id="patient-plan.view" lang={lang} params={{}} />
          <ArrowRight className="directional-icon" size={20} aria-hidden="true" />
        </Link>
      </div>
    </section>
    {children}
    </>
  );
}
