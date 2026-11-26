'use client';

import NumberFlow from '@number-flow/react';
import Link from 'next/link';
import { ArrowRight, Clock } from 'lucide-react';
import { useMemo } from 'react';
import { parseUtcTime } from '../../lib/contracts';
import { Message } from '../../lib/messages';
import type { PatientPlan } from '../../lib/patient-plan/model';
import { buildPatientDay, nextPatientDose } from '../../lib/patient-plan/schedule';
import { cn } from '../../lib/utils';
import { screenHref, type ShellLanguage } from '../../lib/shell/routes';
import { buttonVariants } from '../ui/button';
import { DoseQuantity, patientSlots } from './day-view';
import { usePlanClock } from './runtime';

function RemainingTime({ minutes, lang }: { minutes: number; lang: ShellLanguage }) {
  const hours = Math.floor(minutes / 60);
  const remaining = minutes % 60;
  const label = hours
    ? <Message id="countdown.in-hours-minutes" lang={lang} params={{ hours, minutes: remaining }} />
    : <Message id="countdown.in-minutes" lang={lang} params={{ minutes: remaining }} />;
  const format = { style: 'unit', unitDisplay: 'narrow' } as const;
  return (
    <p className="text-countdown font-bold tabular-nums">
      {lang === "ar" ? label : <>
      <span className="sr-only">{label}</span>
      <span aria-hidden="true" className="flex flex-wrap gap-x-2">
        {hours > 0 && <NumberFlow value={hours} locales={lang} format={{ ...format, unit: 'hour' }} />}
        <NumberFlow value={remaining} locales={lang} format={{ ...format, unit: 'minute' }} />
      </span>
      </>}
    </p>
  );
}

export function PatientCountdown({ active, city, lang }: { active: PatientPlan; city: string; lang: ShellLanguage }) {
  const { time: at, clockUnavailable } = usePlanClock();
  const day = useMemo(() => at && buildPatientDay(city, [active], at), [active, at, city]);
  const next = at && nextPatientDose(day, at);
  const isNormal = active.scheduleKind === 'normal';
  const Icon = patientSlots.find(({ id }) => id === next?.slot)?.Icon ?? Clock;
  const slotTemplate = next?.slot ? 'plan.slot.' + next.slot : null;
  const status = clockUnavailable ? 'patient-plan.clock-error' : !at ? 'patient-plan.loading' : !day ? 'patient-plan.no-timetable' : 'countdown.none-today';

  return (
    <>
    <section className="space-y-4 rounded-panel bg-brand-deep p-5 text-paper shadow-panel" aria-labelledby="next-dose">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="next-dose" className="text-section font-semibold">
          <Message id="patient-plan.next" lang={lang} params={{}} />
        </h2>
        {slotTemplate && <span className="flex items-center gap-2 text-body font-semibold text-brand-on-dark">
          <Icon size={23} aria-hidden="true" /><Message id={slotTemplate} lang={lang} params={{}} />
        </span>}
      </div>
      {next ? <>
        <RemainingTime minutes={next.minutes} lang={lang} />
        <ul className="space-y-1 text-body text-brand-on-dark">
          {next.lines.map((line) => <li key={line.id} className="flex flex-wrap items-baseline gap-x-2">
            <bdi className="min-w-0 wrap-anywhere font-semibold text-paper">{line.name}</bdi>
            <DoseQuantity line={line} lang={lang} />
          </li>)}
        </ul>
        <p className="text-body text-brand-on-dark">
          {isNormal ? <Message id="ramadan.normal-next" lang={lang}
            params={{ time: parseUtcTime(new Date(next.time).toISOString()) }} />
            : <Message id="patient-plan.timetable-unverified" lang={lang} params={{}} />}
        </p>
      </> : <p className="text-body text-brand-on-dark">
        <Message id={status} lang={lang} params={{}} />
      </p>}
      <Link href={screenHref('plan', lang)}
        className={buttonVariants({ variant: 'inverse', className: 'w-full justify-between' })}>
        <Message id="patient-plan.view" lang={lang} params={{}} />
        <ArrowRight className="directional-icon" size={20} aria-hidden="true" />
      </Link>
    </section>
    {day && !isNormal && <section aria-labelledby="daily-schedule">
      <h2 id="daily-schedule" className="text-section font-bold">
        <Message id="patient-plan.schedule" lang={lang} params={{}} />
      </h2>
      <ol className="mt-3 grid grid-cols-3 rounded-panel border border-line bg-surface">
        {patientSlots.map(({ id, Icon }) => {
          const upcoming = next?.slot === id && day.today.some(({ time }) => time === next.time);
          return <li key={id}
            className={cn('shell-divider flex min-w-0 flex-col items-center gap-1 px-1 py-3 text-body font-semibold',
              upcoming ? 'text-brand-deep' : 'text-muted-ink')}>
            <span className={cn('grid size-9 place-items-center rounded-pill', upcoming && 'bg-brand-soft')}>
              <Icon size={22} aria-hidden="true" />
            </span>
            <Message id={'plan.slot.' + id} lang={lang} params={{}} />
          </li>;
        })}
      </ol>
    </section>}
    </>
  );
}
