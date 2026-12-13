'use client';

import Image from 'next/image';
import { CalendarClock, Package, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { parseUtcTime } from '../../lib/contracts';
import type { PatientLine, PatientPlan } from '../../lib/patient-plan/model';
import { Message } from '../../lib/messages';
import { buildPatientDay, nextPatientDose, patientScheduleTime, type ScheduledLine } from '../../lib/patient-plan/schedule';
import { cn } from '../../lib/utils';
import type { ShellLanguage } from '../../lib/shell/routes';
import { StaggeredItem } from '../ui/motion';
import { usePlanClock } from './runtime';
import { PlanSkeleton } from './skeleton';
import { patientSlots } from './slots';

export function DoseQuantity({ line, lang }: { line: ScheduledLine; lang: ShellLanguage }) {
  const id = ['tablet', 'tablets'].includes(line.unit)
    ? (line.quantity === 1 ? 'patient-plan.tablet' : 'patient-plan.tablets')
    : 'patient-plan.prescribed-dose';
  if (line.unit !== 'prescribed-dose' && !['tablet', 'tablets'].includes(line.unit)) {
    return <Message id="plan.line.pharmacist-decides" lang={lang} params={{}} />;
  }
  return <Message id={id} lang={lang} params={{ quantity: line.quantity }} />;
}

function BoxPicture({ line }: { line: PatientLine }) {
  const [failed, setFailed] = useState(false);
  return line.photo && !failed
    ? <Image unoptimized src={'/api/patient-plan/photo?medicine=' + line.medicineId} alt=""
        onError={() => setFailed(true)} width={48} height={48}
        className="size-12 shrink-0 rounded-control border border-line bg-paper object-contain" />
    : <span className="grid size-12 shrink-0 place-items-center rounded-control bg-brand-soft text-brand-deep">
        <Package size={23} aria-hidden="true" />
      </span>;
}

function LineTiming({ line, lang }: { line: ScheduledLine; lang: ShellLanguage }) {
  if (line.timing?.kind === 'fixed-clock') {
    const digits = new Intl.NumberFormat(lang, {
      minimumIntegerDigits: 2, numberingSystem: lang === 'ar' ? 'arab' : 'latn',
    });
    return <time dir="ltr" dateTime={line.timing.localTime}>
      {line.timing.localTime.split(':').map((value) => digits.format(Number(value))).join(':')}
    </time>;
  }
  if (line.slot && line.timing?.kind === 'before-meal') {
    return <Message id="patient-plan.before-meal" lang={lang}
      params={{ minutes: line.timing.minutes, slot: line.slot }} />;
  }
  return <Message id={'plan.slot.' + line.slot} lang={lang} params={{}} />;
}

// The clock column every dose list ends with: one size and alignment on every screen.
export function DoseClock({ time, lang, className }: { time: number; lang: ShellLanguage; className?: string }) {
  return <span className={cn('shrink-0 whitespace-nowrap text-section font-bold tabular-nums', className)}>
    <Message id="patient-plan.time" lang={lang} params={{ time: parseUtcTime(new Date(time).toISOString()) }} />
  </span>;
}

export type RowState = 'next' | 'past' | 'later';

export const doseState = (time: number | undefined, at: Date | null, next: number | undefined): RowState | undefined =>
  time === undefined || !at ? undefined : time === next ? 'next' : time < at.getTime() ? 'past' : 'later';

export const clockTone = (state?: RowState) =>
  state === 'next' ? 'text-amber-surface' : state === 'past' ? 'text-muted-ink' : 'text-ink';

function MedicineRow({ line, lang, time, index, state }: {
  line: PatientLine; lang: ShellLanguage; time?: number; index: number; state?: RowState;
}) {
  const lit = state === 'next';
  return (
    <StaggeredItem index={index} className={cn('flex items-center gap-3 p-3',
      lit && 'bg-brand-deep text-paper', state === 'past' && 'text-muted-ink')}>
      <BoxPicture key={line.medicineId + line.photo} line={line} />
      <div className="min-w-0 flex-1">
        <p className="wrap-anywhere text-body font-semibold"><bdi>{line.name}</bdi></p>
        <div className={cn('flex flex-wrap items-baseline gap-x-2 text-body', lit ? 'text-brand-on-dark' : 'text-muted-ink')}>
          {line.kind === 'scheduled'
            ? <DoseQuantity line={line} lang={lang} />
            : <Message id={line.kind === 'waiting-for-prescriber'
              ? 'plan.line.waiting-for-doctor' : 'plan.line.pharmacist-decides'} lang={lang} params={{}} />}
          {time === undefined && line.kind === 'scheduled' && line.timing && <LineTiming line={line} lang={lang} />}
        </div>
      </div>
      {time !== undefined && <DoseClock time={time} lang={lang} className={clockTone(state)} />}
    </StaggeredItem>
  );
}

export function Pharmacist({ plan, lang }: { plan: PatientPlan; lang: ShellLanguage }) {
  return <p className="flex items-start gap-2 text-body text-muted-ink">
    <ShieldCheck size={21} aria-hidden="true" className="mt-1 shrink-0 text-brand" />
    <span>
      <Message id="plan.status.approved" lang={lang} params={{}} />{' '}
      <bdi className="wrap-anywhere font-semibold text-ink">{plan.pharmacist}</bdi>
    </span>
  </p>;
}

export function DayView({ plan, lang, city, fake }: { plan: PatientPlan; lang: ShellLanguage; city: string; fake: boolean }) {
  const { time, clockUnavailable } = usePlanClock();
  const at = time && patientScheduleTime(city, plan, time, fake);
  const day = at && buildPatientDay(city, [plan], at);
  const next = at && nextPatientDose(day, at);
  const rowState = (time?: number) => doseState(time, at, next?.time);
  const isNormal = plan.scheduleKind === 'normal';
  const unscheduled = plan.lines.filter(({ kind }) => kind !== 'scheduled');
  const scheduled = plan.lines.filter((line) => line.kind === 'scheduled');
  const dosesFor = (slot: ScheduledLine['slot']) => day
    ? day.today.filter(({ line }) => line.slot === slot)
    : scheduled.filter((line) => line.slot === slot).map((line) => ({ line, time: undefined }));

  return (
    <section className="space-y-4" aria-labelledby="patient-day-heading">
      <div className="space-y-1">
        <h2 id="patient-day-heading" className="text-section font-bold">
          <Message id={isNormal ? "ramadan.normal" : "patient-plan.active"} lang={lang} params={{}} />
        </h2>
        <Pharmacist plan={plan} lang={lang} />
      </div>
      {clockUnavailable && <p role="status" className="text-body text-muted-ink">
        <Message id="patient-plan.clock-error" lang={lang} params={{}} />
      </p>}
      {at && !day && <p className="rounded-panel border border-line bg-surface p-4 text-body text-muted-ink">
        <Message id="patient-plan.no-timetable" lang={lang} params={{}} />
      </p>}
      {!at && !clockUnavailable ? <PlanSkeleton lang={lang} /> : <div className="overflow-hidden rounded-panel border border-line bg-surface">
        {!isNormal && patientSlots.map(({ id, Icon, tone }) => {
          const doses = dosesFor(id);
          return <section key={id} className="border-b border-line last:border-b-0">
            <h3 className={cn('flex items-center gap-2 px-4 py-3 text-body font-bold', tone)}>
              <Icon size={22} aria-hidden="true" /><Message id={'plan.slot.' + id} lang={lang} params={{}} />
            </h3>
            {doses.length ? <ul className="divide-y divide-line">
              {doses.map(({ line, time }, index) =>
                <MedicineRow key={line.id} line={line} lang={lang} time={time} index={index} state={rowState(time)} />)}
            </ul> : <p className="p-3 text-body text-muted-ink">
              <Message id="patient-plan.empty-slot" lang={lang} params={{}} />
            </p>}
          </section>;
        })}
        {dosesFor(null).length > 0 && <section>
          <h3 className="flex items-center gap-2 bg-brand-soft px-3 py-2 text-body font-bold text-brand-deep">
            <CalendarClock size={22} aria-hidden="true" />
            <Message id={isNormal ? "ramadan.normal" : "patient-plan.fixed"} lang={lang} params={{}} />
          </h3>
          <ul className="divide-y divide-line">
            {dosesFor(null).map(({ line, time }, index) =>
              <MedicineRow key={line.id} line={line} lang={lang} time={time} index={index} state={rowState(time)} />)}
          </ul>
        </section>}
      </div>}
      {day && !isNormal && <p className="text-body text-muted-ink">
        <Message id="patient-plan.timetable-unverified" lang={lang} params={{}} />
      </p>}
      {unscheduled.length > 0 && <ul className="divide-y divide-line rounded-panel border border-line bg-surface">
        {unscheduled.map((line, index) => <MedicineRow key={line.id} line={line} lang={lang} index={index} />)}
      </ul>}
    </section>
  );
}

export function ApprovedPreview({ plan, lang }: { plan: PatientPlan; lang: ShellLanguage }) {
  const order = (line: PatientLine) => line.kind === 'scheduled'
    ? (line.slot === null ? patientSlots.length : patientSlots.findIndex(({ id }) => id === line.slot))
    : patientSlots.length + 1;
  const lines = [...plan.lines].sort((left, right) => order(left) - order(right));
  return <ul className="divide-y divide-line rounded-control border border-line bg-surface">
    {lines.map((line) => <li key={line.id} className="flex items-center gap-3 p-3">
      <BoxPicture key={line.medicineId + line.photo} line={line} />
      <div className="min-w-0 grow">
        <p className="wrap-anywhere text-body font-semibold"><bdi>{line.name}</bdi></p>
        {line.kind === 'scheduled' ? <p className="flex flex-wrap gap-x-2 text-body text-muted-ink">
          <DoseQuantity line={line} lang={lang} />
          <LineTiming line={line} lang={lang} />
        </p> : <p className="text-body text-muted-ink">
          <Message id={line.kind === 'waiting-for-prescriber'
            ? 'plan.line.waiting-for-doctor' : 'plan.line.pharmacist-decides'} lang={lang} params={{}} />
        </p>}
      </div>
    </li>)}
  </ul>;
}
