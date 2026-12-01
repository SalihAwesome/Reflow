'use client';

import NumberFlow from '@number-flow/react';
import Link from 'next/link';
import { ArrowRight, Check, Clock } from 'lucide-react';
import { motion } from 'motion/react';
import { useMemo, type ReactNode } from 'react';
import { parseUtcTime } from '../../lib/contracts';
import { Message } from '../../lib/messages';
import type { PatientPlan } from '../../lib/patient-plan/model';
import { buildPatientDay, nextPatientDose, patientScheduleTime } from '../../lib/patient-plan/schedule';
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
  if (lang === 'ar') return <p className="text-countdown font-bold">
    <motion.span key={minutes} className="motion-transform inline-block"
      initial={reduced ? false : { opacity: 0.55, y: 6 }} animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: easeOut }}>{label}</motion.span>
  </p>;
  const unit = (value: number, unit: 'hour' | 'minute') => <NumberFlow value={value} locales={lang}
    animated={!reduced} transformTiming={digitTiming} opacityTiming={digitTiming}
    format={{ style: 'unit', unitDisplay: 'narrow', unit }} />;
  return (
    <p className="text-countdown font-bold tabular-nums">
      <span className="sr-only">{label}</span>
      <span aria-hidden="true" className="flex flex-wrap items-center gap-x-2">
        {hours > 0 && unit(hours, 'hour')}
        {unit(remaining, 'minute')}
      </span>
    </p>
  );
}

export function PatientCountdown({ active, city, lang, fake, children }: {
  active: PatientPlan; city: string; lang: ShellLanguage; fake: boolean; children?: ReactNode;
}) {
  const { time, clockUnavailable } = usePlanClock();
  const at = useMemo(() => time && patientScheduleTime(city, active, time, fake), [active, city, time, fake]);
  const day = useMemo(() => at && buildPatientDay(city, [active], at), [active, at, city]);
  const next = at && nextPatientDose(day, at);
  const isNormal = active.scheduleKind === 'normal';
  const Icon = patientSlots.find(({ id }) => id === next?.slot)?.Icon ?? Clock;
  const slotTemplate = next?.slot ? 'plan.slot.' + next.slot : null;
  const status = clockUnavailable ? 'patient-plan.clock-error' : !day ? 'patient-plan.no-timetable' : 'countdown.none-today';

  const upcoming = next?.slot && day?.today.some(({ time }) => time === next.time)
    ? patientSlots.findIndex(({ id }) => id === next.slot) : patientSlots.length;

  return (
    <>
    <section data-tour="next-dose" className="space-y-5 rounded-panel bg-brand-deep p-5 text-paper shadow-panel" aria-labelledby="next-dose">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="next-dose" className="text-section font-semibold text-brand-on-dark">
          <Message id="patient-plan.next" lang={lang} params={{}} />
        </h2>
        {slotTemplate && <span className="flex items-center gap-2 rounded-pill bg-brass px-3 py-1 text-ui font-bold text-brand-deep">
          <Icon size={20} aria-hidden="true" /><Message id={slotTemplate} lang={lang} params={{}} />
        </span>}
      </div>
      {next ? <>
        <RemainingTime minutes={next.minutes} lang={lang} />
        <ul className="space-y-1 text-body text-brand-on-dark">
          {next.lines.map((line, index) => <StaggeredItem key={line.id} index={index} className="flex flex-wrap items-baseline gap-x-2">
            <bdi className="min-w-0 wrap-anywhere font-semibold text-paper">{line.name}</bdi>
            <DoseQuantity line={line} lang={lang} />
          </StaggeredItem>)}
        </ul>
      </> : !at && !clockUnavailable ? <PlanSkeleton lang={lang} countdown /> : <p className="text-body text-brand-on-dark">
        <Message id={status} lang={lang} params={{}} />
      </p>}
      {day && !isNormal && <section aria-labelledby="daily-schedule">
        <h3 id="daily-schedule" className="sr-only">
          <Message id="patient-plan.schedule" lang={lang} params={{}} />
        </h3>
        <ol className="day-line grid grid-cols-3">
          {patientSlots.map(({ id, Icon }, index) => {
            const state = index < upcoming ? 'done' : index === upcoming ? 'next' : 'later';
            return <li key={id} data-state={state}
              className="day-line-step relative flex min-w-0 flex-col items-center gap-2 text-center text-body font-semibold">
              <span className={cn('octagon relative z-1 grid size-10 place-items-center',
                state === 'done' && 'bg-brand-on-dark text-brand-deep',
                state === 'next' && 'bg-brass text-brand-deep',
                state === 'later' && 'border-2 border-brand-on-dark bg-brand-deep text-brand-on-dark')}>
                {state === 'done' ? <Check size={20} aria-hidden="true" /> : <Icon size={20} aria-hidden="true" />}
              </span>
              <span className={state === 'next' ? 'text-paper' : 'text-brand-on-dark'}
                aria-current={state === 'next' ? 'step' : undefined}>
                <Message id={'plan.slot.' + id} lang={lang} params={{}} />
              </span>
            </li>;
          })}
        </ol>
      </section>}
      {next && <p className="text-body text-brand-on-dark">
        {isNormal ? <Message id="ramadan.normal-next" lang={lang}
          params={{ time: parseUtcTime(new Date(next.time).toISOString()) }} />
          : <Message id="patient-plan.timetable-unverified" lang={lang} params={{}} />}
      </p>}
      <Link href={screenHref('plan', lang)}
        className={buttonVariants({ variant: 'inverse', className: 'w-full justify-between text-body' })}>
        <Message id="patient-plan.view" lang={lang} params={{}} />
        <ArrowRight className="directional-icon" size={20} aria-hidden="true" />
      </Link>
    </section>
    {children}
    </>
  );
}
