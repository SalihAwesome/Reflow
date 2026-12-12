'use client';

import NumberFlow from '@number-flow/react';
import Link from 'next/link';
import { ArrowRight, Clock, Info } from 'lucide-react';
import { motion } from 'motion/react';
import { useMemo } from 'react';
import { parseUtcTime } from '../../lib/contracts';
import { Message } from '../../lib/messages';
import type { PatientPlan } from '../../lib/patient-plan/model';
import { buildPatientDay, nextPatientDose, patientScheduleTime, type ScheduledDose } from '../../lib/patient-plan/schedule';
import { shellCopy } from '../../lib/shell/copy';
import { cn } from '../../lib/utils';
import { screenHref, type ShellLanguage } from '../../lib/shell/routes';
import { buttonVariants } from '../ui/button';
import { easeOut, StaggeredItem, useReducedMotion } from '../ui/motion';
import { DoseClock, DoseQuantity } from './day-view';
import { patientSlots } from './slots';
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
  if (lang === 'ar') return <p className="text-countdown font-bold text-balance tabular-nums">
    <motion.span key={minutes} className="motion-transform inline-block max-w-full"
      initial={reduced ? false : { opacity: 0.55, y: 6 }} animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: easeOut }}>{label}</motion.span>
  </p>;
  const unit = (value: number, unit: 'hour' | 'minute') => <NumberFlow value={value} locales={lang}
    animated={!reduced} transformTiming={digitTiming} opacityTiming={digitTiming}
    format={{ style: 'unit', unitDisplay: 'narrow', unit }} />;
  return (
    <p className="text-countdown font-bold tabular-nums">
      <span className="sr-only">{label}</span>
      <span aria-hidden="true" className="flex flex-wrap items-center gap-x-3">
        {hours > 0 && unit(hours, 'hour')}
        {unit(remaining, 'minute')}
      </span>
    </p>
  );
}

function SlotName({ slot, lang, className }: { slot: ScheduledDose['line']['slot']; lang: ShellLanguage; className?: string }) {
  const entry = patientSlots.find(({ id }) => id === slot);
  const Icon = entry?.Icon ?? Clock;
  return <span className={cn('flex items-center gap-2', className)}>
    <Icon size={22} aria-hidden="true" className="shrink-0" />
    <Message id={entry ? 'plan.slot.' + entry.id : 'patient-plan.fixed'} lang={lang} params={{}} />
  </span>;
}

function laterRows(day: NonNullable<ReturnType<typeof buildPatientDay>>, after: number) {
  const rows = new Map<number, ScheduledDose[]>();
  for (const dose of day.today) {
    if (dose.time > after) rows.set(dose.time, [...(rows.get(dose.time) ?? []), dose]);
  }
  return [...rows].map(([time, doses]) => ({ time, doses }));
}

export function PatientCountdown({ active, city, lang, fake }: {
  active: PatientPlan; city: string; lang: ShellLanguage; fake: boolean;
}) {
  const { time, clockUnavailable } = usePlanClock();
  const at = useMemo(() => time && patientScheduleTime(city, active, time, fake), [active, city, time, fake]);
  const day = useMemo(() => at && buildPatientDay(city, [active], at), [active, at, city]);
  const next = at && nextPatientDose(day, at);
  const isNormal = active.scheduleKind === 'normal';
  const later = day && next && !isNormal ? laterRows(day, next.time) : [];
  const status = clockUnavailable ? 'patient-plan.clock-error' : !day ? 'patient-plan.no-timetable' : 'countdown.none-today';

  return (
    <section data-tour="next-dose" className="overflow-hidden rounded-panel bg-surface shadow-panel" aria-labelledby="next-dose">
      <div className="space-y-4 bg-brand-deep p-4 text-paper compact:p-5 sm:p-6">
        <div data-tour-detail className="space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="next-dose" className="text-section font-semibold">
              <Message id="patient-plan.next" lang={lang} params={{}} />
            </h2>
            {next?.slot && <SlotName slot={next.slot} lang={lang} className="text-body font-semibold text-amber-surface" />}
          </div>
          {next && <RemainingTime minutes={next.minutes} lang={lang} />}
        </div>
        {next ? <>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-control bg-brand px-4 py-3">
            <ul className="min-w-0 grow basis-36 divide-y divide-brand-on-dark/25 text-body">
              {next.lines.map((line, index) => <StaggeredItem key={line.id} index={index}
                className="py-2 first:pt-0 last:pb-0">
                <span className="block wrap-anywhere font-bold"><bdi>{line.name}</bdi></span>
                <span className="block text-brand-on-dark"><DoseQuantity line={line} lang={lang} /></span>
              </StaggeredItem>)}
            </ul>
            <DoseClock time={next.time} lang={lang} className="ms-auto text-amber-surface" />
          </div>
          <p className="flex items-start gap-2 text-body text-pretty text-brand-on-dark">
            {!isNormal && <Info size={19} aria-hidden="true" className="mt-1.5 shrink-0" />}
            {isNormal ? <Message id="ramadan.normal-next" lang={lang}
              params={{ time: parseUtcTime(new Date(next.time).toISOString()) }} />
              : <Message id="patient-plan.timetable-unverified" lang={lang} params={{}} />}
          </p>
        </> : !at && !clockUnavailable ? <PlanSkeleton lang={lang} countdown /> : <p className="text-body text-brand-on-dark">
          <Message id={status} lang={lang} params={{}} />
        </p>}
      </div>
      {later.length > 0 && <section aria-labelledby="later-today" className="border-b border-line px-4 pt-4 compact:px-5 sm:px-6">
        <h3 id="later-today" className="text-section font-bold">{shellCopy[lang].laterToday}</h3>
        <ol className="divide-y divide-line">
          {later.map((row) => <li key={row.time} className="flex items-center justify-between gap-3 py-3">
            <div className="min-w-0">
              <SlotName slot={row.doses[0].line.slot} lang={lang} className="text-body font-semibold text-brand-deep" />
              <p className="wrap-anywhere text-body text-muted-ink">
                {row.doses.map(({ line }, index) => <span key={line.id}>{index > 0 && ' · '}<bdi>{line.name}</bdi></span>)}
              </p>
            </div>
            <DoseClock time={row.time} lang={lang} />
          </li>)}
        </ol>
      </section>}
      <Link href={screenHref('plan', lang)}
        className={buttonVariants({ variant: 'inverse', className: 'min-h-15 w-full justify-between rounded-none text-body text-brand focus-visible:-outline-offset-4 focus-visible:outline-brand compact:px-5 sm:px-6' })}>
        <Message id="patient-plan.view" lang={lang} params={{}} />
        <ArrowRight className="directional-icon shrink-0" size={20} aria-hidden="true" />
      </Link>
    </section>
  );
}
