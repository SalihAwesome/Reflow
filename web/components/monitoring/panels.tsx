import Link from 'next/link';
import { BellOff, ChevronDown, CircleAlert, CircleCheck, History, Mail, Phone, TriangleAlert, Users, XCircle } from 'lucide-react';
import { z } from 'zod';
import { renderTemplate } from '../../lib/messages';
import { breakFastHref, type ShellLanguage } from '../../lib/shell/routes';
import { alertCopy, monitorMarkup } from '../../lib/monitoring/copy';
import type { MonitorAlert, MonitorPatient, MonitorViewer } from '../../lib/monitoring/model';
import { monitorLight } from '../../lib/monitoring/policy';
import { cn } from '../../lib/utils';
import { buttonVariants } from '../ui/button';
import { AlertAction, OpenPlan } from './actions';

const panel = 'rounded-panel border border-line bg-surface p-5';
const pill = 'inline-flex w-fit items-center gap-1.5 rounded-pill px-2.5 py-0.5 text-caption font-semibold';
const action = buttonVariants({ variant: 'outline', className: 'gap-2 px-3' });
const disclosure = 'press-feedback inline-flex min-h-tap cursor-pointer list-none items-center gap-2 rounded-control border border-line-strong bg-surface px-3 text-ui font-semibold text-ink hover:border-brand hover:bg-brand-soft active:bg-brand-soft';
const headerCell = 'sticky top-0 z-1 border-b border-line bg-canvas px-3 py-2 text-caption font-semibold text-muted-ink sm:px-4';
const levels = {
  red: { icon: CircleAlert, tone: 'bg-red-surface text-red-ink', ink: 'text-red-ink' },
  amber: { icon: TriangleAlert, tone: 'bg-amber-surface text-amber-ink', ink: 'text-amber-ink' },
  green: { icon: CircleCheck, tone: 'bg-green-surface text-green-ink', ink: 'text-green-ink' },
};
const priority = { red: 0, amber: 1, green: 2 };
const compareAlerts = (a: MonitorAlert, b: MonitorAlert) =>
  priority[a.level] - priority[b.level] || Date.parse(b.occurredAt) - Date.parse(a.occurredAt);

function Chevron() {
  return <ChevronDown size={18} aria-hidden="true" className="shrink-0 text-muted-ink transition-transform group-open:rotate-180 motion-reduce:transition-none" />;
}

// Splits alertTime's reading into the board's two parts: the clock time and the day under it.
function boardTime(value: string, lang: ShellLanguage) {
  const options = { timeZone: 'Asia/Qatar', numberingSystem: lang === 'ar' ? 'arab' : 'latn' } as const;
  const date = new Date(value);
  return {
    time: new Intl.DateTimeFormat(lang, { ...options, timeStyle: 'short' }).format(date),
    day: new Intl.DateTimeFormat(lang, { ...options, dateStyle: 'medium' }).format(date),
  };
}

function BoardTime({ value, lang, large = false }: { value: string; lang: ShellLanguage; large?: boolean }) {
  const { time, day } = boardTime(value, lang);
  return <time dateTime={value} className="block text-end">
    <span className={cn('board-figures block whitespace-nowrap font-semibold', large ? 'text-section' : 'text-ui')}>{time}</span>
    <span className="board-figures block whitespace-nowrap text-caption text-muted-ink">{day}</span>
  </time>;
}

export function MonitorState({ lang, kind, href, console = false }: {
  lang: ShellLanguage; kind: 'sign-in' | 'unavailable' | 'loading' | 'empty'; href: string; console?: boolean;
}) {
  const copy = monitorMarkup[lang];
  const label = {
    'sign-in': copy.signIn, unavailable: renderTemplate('monitor.load-error', {}, lang), loading: copy.loading,
    empty: console ? copy.emptyBoard : copy.emptyInbox,
  }[kind];
  const Icon = kind === 'unavailable' ? TriangleAlert : kind === 'empty' ? (console ? Users : BellOff) : null;

  return <section className={panel} aria-busy={kind === 'loading' || undefined}>
    <p role={kind === 'unavailable' ? 'alert' : 'status'} className={cn('flex items-start gap-3 text-body',
      kind === 'unavailable' ? 'text-red-ink' : 'text-muted-ink')}>
      {Icon && <Icon size={22} strokeWidth={1.75} aria-hidden="true" className="mt-1 shrink-0" />}
      <span>{label}</span>
    </p>
    {(kind === 'sign-in' || kind === 'unavailable') && (
      <Link href={href} prefetch={false} className={cn(action, 'mt-4')}>
        {kind === 'sign-in' ? copy.signInLink : copy.retry}
      </Link>
    )}
  </section>;
}

function Level({ lang, level, className }: { lang: ShellLanguage; level: MonitorAlert['level']; className?: string }) {
  const { icon: Icon, tone } = levels[level];
  return <span className={cn(pill, tone, className)}>
    <Icon size={16} aria-hidden="true" />{monitorMarkup[lang][level]}
  </span>;
}

export function AlertInbox({ viewer, lang }: { viewer: MonitorViewer; lang: ShellLanguage }) {
  const copy = monitorMarkup[lang];
  if (!viewer.alerts.length) return <MonitorState lang={lang} kind="empty" href="" />;
  return <ul className="divide-y divide-line overflow-clip rounded-panel border border-line bg-surface">
    {viewer.alerts.toSorted(compareAlerts).map((alert) => {
      const content = alertCopy(alert, lang);
      const { icon: Icon, tone, ink } = levels[alert.level];
      const red = alert.level === 'red';
      return <li key={alert.id} className={cn('flex items-start gap-3 px-4 py-3', red && 'bg-red-surface')}>
        <span className={cn('grid size-10 shrink-0 place-items-center rounded-control', red ? 'bg-paper text-red-ink' : tone)}>
          <Icon size={22} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          {alert.patientName && <p className="text-ui font-semibold text-muted-ink wrap-anywhere"><bdi>{alert.patientName}</bdi></p>}
          <h2 className={cn('font-sans text-body font-semibold wrap-anywhere', red && 'text-red-ink')}>{content.title}</h2>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className={cn('text-ui font-semibold', ink)}>{copy[alert.level]}</span>
            {alert.simulated && <span className={cn(pill, 'bg-simulated-surface text-simulated-ink')}>{copy.simulated}</span>}
          </div>
          {viewer.role === 'caregiver' && <p className="mt-1 text-ui font-semibold text-muted-ink">{copy.forPatient}</p>}
          <p className="mt-1 text-body text-muted-ink">{content.next}</p>
          {viewer.role === 'patient' && ['glucoseOutOfRange', 'alarmingSymptom', 'breakFastOutOfRange', 'breakFastNoReading'].includes(alert.type) && (
            <Link href={breakFastHref(lang)} className="inline-flex min-h-tap items-center text-body font-semibold text-brand underline underline-offset-4 hover:no-underline">
              {renderTemplate('safety.break-fast.title', {}, lang)}
            </Link>
          )}
          {alert.acknowledged && <p className="mt-1 flex items-center gap-1.5 text-ui text-muted-ink">
            <CircleCheck size={18} aria-hidden="true" className="shrink-0 text-green-ink" />{copy.patientAcknowledged}
          </p>}
          {viewer.role === 'patient' && <AlertAction id={alert.id} lang={lang} />}
        </div>
        <div className="shrink-0"><BoardTime value={alert.occurredAt} lang={lang} large /></div>
      </li>;
    })}
  </ul>;
}

function TimelineRow({ alert, lang }: { alert: MonitorPatient['alerts'][number]; lang: ShellLanguage }) {
  const copy = monitorMarkup[lang];
  return <li className="grid gap-2 py-3">
    <div className="flex items-start justify-between gap-4">
      <div className="grid min-w-0 gap-1">
        <p className="text-ui font-semibold wrap-anywhere">{alertCopy(alert, lang).title}</p>
        <div className="flex flex-wrap items-center gap-1.5">
          {alert.status === 'open' ? <Level level={alert.level} lang={lang} /> : (
            <span className={cn(pill, 'bg-unscheduled-surface text-unscheduled-ink')}><XCircle size={16} aria-hidden="true" />{copy.closed}</span>
          )}
          {alert.simulated && <span className={cn(pill, 'bg-simulated-surface text-simulated-ink')}>{copy.simulated}</span>}
        </div>
        {alert.note && <p className="text-ui text-muted-ink wrap-anywhere"><bdi>{alert.note}</bdi></p>}
      </div>
      <BoardTime value={alert.occurredAt} lang={lang} />
    </div>
    {alert.status === 'open' && <CloseAlert alert={alert} lang={lang} />}
  </li>;
}

function CloseAlert({ alert, lang }: { alert: MonitorAlert; lang: ShellLanguage }) {
  return <details className="group open:basis-full">
    <summary className={disclosure}>{monitorMarkup[lang].close}<Chevron /></summary>
    <div className="max-w-xl"><AlertAction id={alert.id} lang={lang} close /></div>
  </details>;
}

function PatientRows({ patient, lang }: { patient: MonitorPatient & { light: MonitorAlert['level'] }; lang: ShellLanguage }) {
  const copy = monitorMarkup[lang];
  const email = z.email().safeParse(patient.email);
  const open = patient.alerts.filter(({ status }) => status === 'open').sort(compareAlerts);
  const closed = patient.alerts.filter(({ status }) => status === 'closed');
  const [latest, ...earlier] = open;
  const red = patient.light === 'red';
  return <tbody className={cn('border-t border-line first-of-type:border-t-0', red && 'bg-red-surface')}>
    <tr className="align-top">
      <th scope="row" className="px-3 pb-2 pt-3 text-start font-normal sm:ps-5">
        <h2 className="font-sans text-body font-semibold wrap-anywhere"><bdi>{patient.name}</bdi></h2>
        <div className="mt-1 flex flex-wrap gap-1.5">
          <Level lang={lang} level={patient.light} className={cn('md:hidden', red && 'bg-paper')} />
          {patient.fake && <span className={cn(pill, 'bg-fake-surface text-fake-ink')}>{copy.fake}</span>}
        </div>
      </th>
      <td className="hidden px-3 pb-2 pt-3 sm:px-4 md:table-cell">
        <Level lang={lang} level={patient.light} className={cn(red && 'bg-paper')} />
      </td>
      <td className="px-3 pb-2 pt-3 sm:px-4">
        {latest ? <div className="grid gap-1">
          <p className={cn('text-ui font-semibold wrap-anywhere', red && 'text-red-ink')}>{alertCopy(latest, lang).title}</p>
          {latest.simulated && <span className={cn(pill, 'bg-simulated-surface text-simulated-ink')}>{copy.simulated}</span>}
          {latest.note && <p className="text-caption text-muted-ink wrap-anywhere"><bdi>{latest.note}</bdi></p>}
        </div> : <p className="text-ui text-muted-ink">{copy.noEvents}</p>}
      </td>
      <td className="px-3 pb-2 pt-3 sm:pe-5">
        {latest && <BoardTime value={latest.occurredAt} lang={lang} large />}
      </td>
    </tr>
    <tr>
      <td colSpan={4} className="px-3 pb-3 sm:px-5">
        <div className="flex flex-wrap items-center gap-2">
          {patient.phone && <a href={'tel:' + patient.phone} className={action}><Phone size={18} aria-hidden="true" className="text-brand" />{copy.call}</a>}
          {email.success && <a href={'mailto:' + encodeURIComponent(email.data).replace('%40', '@')} className={action}>
            <Mail size={18} aria-hidden="true" className="text-brand" />{copy.message}
          </a>}
          {patient.caseId && <OpenPlan lang={lang} patient={patient.id} />}
          {latest && <CloseAlert alert={latest} lang={lang} />}
          {(earlier.length > 0 || closed.length > 0) && <details className="group open:basis-full">
            <summary className={disclosure}>
              <History size={18} aria-hidden="true" className="shrink-0 text-brand" />{copy.timeline}
              <span className="board-figures text-muted-ink">{new Intl.NumberFormat(lang, { numberingSystem: lang === 'ar' ? 'arab' : 'latn' })
                .format(earlier.length + closed.length)}</span>
              <Chevron />
            </summary>
            <section aria-label={copy.timeline} className="mt-2 border-t border-line">
              {earlier.length > 0 && <ul className="divide-y divide-line">
                {earlier.map((alert) => <TimelineRow key={alert.id} alert={alert} lang={lang} />)}
              </ul>}
              {closed.length > 0 && <>
                <h3 className={cn('pt-3 text-caption font-semibold text-muted-ink', earlier.length > 0 && 'border-t border-line')}>{copy.history}</h3>
                <ul className="divide-y divide-line">
                  {closed.map((alert) => <TimelineRow key={alert.id} alert={alert} lang={lang} />)}
                </ul>
              </>}
            </section>
          </details>}
          {!patient.phone && !email.success && <span className="text-caption text-muted-ink">{copy.noContact}</span>}
          {!patient.caseId && <span className="text-caption text-muted-ink">{copy.noPlan}</span>}
        </div>
      </td>
    </tr>
  </tbody>;
}

export function PatientBoard({ patients, lang }: { patients: MonitorPatient[]; lang: ShellLanguage }) {
  const copy = monitorMarkup[lang];
  const sorted = patients.map((patient) => ({ ...patient, light: monitorLight(patient.alerts) }))
    .sort((a, b) => priority[a.light] - priority[b.light] || a.name.localeCompare(b.name, lang));
  const count = new Intl.NumberFormat(lang, { numberingSystem: lang === 'ar' ? 'arab' : 'latn' });
  return <>
    <ul className="mb-5 grid grid-cols-3 divide-x divide-line overflow-clip rounded-panel border border-line bg-surface" aria-label={copy.filter}>
      {(Object.keys(priority) as (keyof typeof priority)[]).map((level) => {
        const { icon: Icon, ink } = levels[level];
        return <li key={level} className="grid content-start gap-1 px-3 py-3 sm:px-5">
          <span className="board-figures text-title font-semibold">{count.format(sorted.filter(({ light }) => light === level).length)}</span>
          <span className={cn('flex items-center gap-1.5 text-caption font-semibold sm:text-ui', ink)}>
            <Icon size={18} aria-hidden="true" className="shrink-0" />{copy[level]}
          </span>
        </li>;
      })}
    </ul>
    <div className="overflow-clip rounded-panel border border-line bg-surface">
      <table className="w-full border-collapse text-start">
        <thead>
          <tr>
            <th scope="col" className={cn(headerCell, 'text-start sm:ps-5')}>{copy.patient}</th>
            <th scope="col" className={cn(headerCell, 'hidden text-start md:table-cell')}>{copy.filter}</th>
            <th scope="col" colSpan={2} className={cn(headerCell, 'text-start sm:pe-5')}>{copy.timeline}</th>
          </tr>
        </thead>
        {sorted.map((patient) => <PatientRows key={patient.id} patient={patient} lang={lang} />)}
      </table>
    </div>
  </>;
}
