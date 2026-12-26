import Link from 'next/link';
import { CircleAlert, CircleCheck, CircleDashed, History, Mail, MessageSquare, Phone, TriangleAlert } from 'lucide-react';
import { z } from 'zod';
import { chatCopy } from '../../lib/chat/copy';
import { historyCopy } from '../../lib/daily-use/history-copy';
import { renderTemplate } from '../../lib/messages';
import { breakFastHref, consoleChatHref, recordHref, type ShellLanguage } from '../../lib/shell/routes';
import { alertCopy, alertTime, monitorMarkup } from '../../lib/monitoring/copy';
import type { MonitorAlert, MonitorPatient, MonitorViewer } from '../../lib/monitoring/model';
import { monitorLight } from '../../lib/monitoring/policy';
import { cn } from '../../lib/utils';
import { FilterList } from '../shell/filter-list';
import { AlertAction, OpenPlan } from './actions';

const panel = 'rounded-panel border border-line bg-surface p-5';
const pill = 'inline-flex items-center gap-1.5 rounded-pill px-2.5 py-1 text-caption font-semibold';
const action = 'inline-flex min-h-tap items-center gap-2 rounded-control border border-line px-3 text-ui font-semibold text-brand-deep hover:bg-brand-soft active:bg-brand-soft';
const levels = {
  red: { icon: CircleAlert, tone: 'bg-red-surface text-red-ink' },
  amber: { icon: TriangleAlert, tone: 'bg-amber-surface text-amber-ink' },
  green: { icon: CircleCheck, tone: 'bg-green-surface text-green-ink' },
  planless: { icon: CircleDashed, tone: 'bg-unscheduled-surface text-unscheduled-ink' },
};
const priority = { red: 0, amber: 1, green: 2 };
const boardOrder = ['red', 'amber', 'green', 'planless'] as const;
// Nobody follows a patient without an active plan, so "On track" would claim too much.
function patientLight({ alerts, hasPlan }: MonitorPatient): keyof typeof levels {
  const light = monitorLight(alerts);
  return light === 'green' && !hasPlan ? 'planless' : light;
}
const compareAlerts = (a: MonitorAlert, b: MonitorAlert) =>
  priority[a.level] - priority[b.level] || Date.parse(b.occurredAt) - Date.parse(a.occurredAt);

function AlertTime({ value, lang, large = false }: { value: string; lang: ShellLanguage; large?: boolean }) {
  const { time, day } = alertTime(value, lang);
  return <time dateTime={value} className="block shrink-0 text-end">
    <span className={cn('block whitespace-nowrap font-bold tabular-nums', large ? 'text-section' : 'text-ui')}>{time}</span>
    <span className="block whitespace-nowrap text-caption text-muted-ink">{day}</span>
  </time>;
}

export function MonitorState({ lang, kind, href, console = false }: {
  lang: ShellLanguage; kind: 'unavailable' | 'loading' | 'empty'; href: string; console?: boolean;
}) {
  const copy = monitorMarkup[lang];
  const label = {
    unavailable: renderTemplate('monitor.load-error', {}, lang), loading: copy.loading,
    empty: console ? copy.emptyBoard : copy.emptyInbox,
  }[kind];

  return <section className={panel} aria-busy={kind === 'loading' || undefined}>
    <p role={kind === 'unavailable' ? 'alert' : 'status'} className="text-body text-muted-ink">{label}</p>
    {kind === 'unavailable' && <Link href={href} prefetch={false} className={cn(action, 'mt-3')}>{copy.retry}</Link>}
  </section>;
}

function Level({ lang, level }: { lang: ShellLanguage; level: keyof typeof levels }) {
  const { icon: Icon, tone } = levels[level];
  return <span className={cn(pill, tone)}>
    <Icon size={16} aria-hidden="true" />{monitorMarkup[lang][level]}
  </span>;
}

export function AlertInbox({ viewer, lang }: { viewer: MonitorViewer; lang: ShellLanguage }) {
  const copy = monitorMarkup[lang];
  if (!viewer.alerts.length) return <MonitorState lang={lang} kind="empty" href="" />;
  return <ul className="grid gap-3">
    {viewer.alerts.toSorted(compareAlerts).map((alert) => {
      const content = alertCopy(alert, lang, viewer.role === 'patient' ? 'patient' : 'other');
      return <li key={alert.id} className={panel}>
        <div className="flex items-start justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <Level level={alert.level} lang={lang} />
            {alert.simulated && <span className={cn(pill, 'bg-simulated-surface text-simulated-ink')}>{copy.simulated}</span>}
          </div>
          <AlertTime value={alert.occurredAt} lang={lang} large />
        </div>
        {alert.patientName && <p className="mt-3 text-caption font-semibold text-muted-ink"><bdi>{alert.patientName}</bdi></p>}
        <h2 className="mt-3 text-section font-semibold">{content.title}</h2>
        {viewer.role === 'caregiver' && <p className="mt-2 text-caption font-semibold text-muted-ink">{copy.forPatient}</p>}
        <p className="mt-2 text-body text-muted-ink">{content.next}</p>
        {viewer.role === 'patient' && ['glucoseOutOfRange', 'alarmingSymptom', 'breakFastOutOfRange', 'breakFastNoReading'].includes(alert.type) && (
          <Link href={breakFastHref(lang)} className="inline-flex min-h-tap items-center font-semibold text-brand-deep underline">
            {renderTemplate('safety.break-fast.title', {}, lang)}
          </Link>
        )}
        {alert.acknowledged ? <p className="mt-2 text-body text-muted-ink">
          {viewer.role === 'patient' ? renderTemplate('monitor.still-open', {}, lang) : copy.patientAcknowledged}
        </p> : viewer.role === 'patient' && <AlertAction id={alert.id} lang={lang} />}
      </li>;
    })}
  </ul>;
}

function TimelineRow({ alert, lang }: { alert: MonitorPatient['alerts'][number]; lang: ShellLanguage }) {
  const copy = monitorMarkup[lang];
  return <li className="grid gap-2 py-3 first:pt-0 last:pb-0">
    <div className="flex items-start justify-between gap-4">
      <div className="grid min-w-0 gap-2">
        <p className="text-ui font-semibold wrap-anywhere">{alertCopy(alert, lang, 'other').title}</p>
        <div className="flex flex-wrap items-center gap-2">
          {alert.status === 'open' ? <Level level={alert.level} lang={lang} /> : (
            <span className={cn(pill, 'bg-unscheduled-surface text-unscheduled-ink')}>{copy.closed}</span>
          )}
          {alert.simulated && <span className={cn(pill, 'bg-simulated-surface text-simulated-ink')}>{copy.simulated}</span>}
        </div>
        {alert.note && <p className="text-ui text-muted-ink wrap-anywhere"><bdi>{alert.note === 'sent-late' ? copy.sentLate : alert.note}</bdi></p>}
      </div>
      <AlertTime value={alert.occurredAt} lang={lang} />
    </div>
    {alert.status === 'open' && <details>
      <summary className="w-fit min-h-tap cursor-pointer rounded-control py-3 text-ui font-semibold text-brand-deep">{copy.close}</summary>
      <AlertAction id={alert.id} lang={lang} close />
    </details>}
  </li>;
}

// `chats` holds the patients whose pharmacist the viewer is.
export function PatientBoard({ patients, lang, chats }: { patients: MonitorPatient[]; lang: ShellLanguage; chats?: ReadonlySet<string> }) {
  const copy = monitorMarkup[lang];
  const sorted = patients.map((patient) => ({ ...patient, light: patientLight(patient) }))
    .sort((a, b) => boardOrder.indexOf(a.light) - boardOrder.indexOf(b.light) || a.name.localeCompare(b.name, lang));
  return <FilterList lang={lang} label={copy.filter} barClass="mb-5" listClass="grid gap-4"
    filters={boardOrder.map((level) => {
      const Icon = levels[level].icon;
      return { id: level, label: copy[level], icon: <Icon size={18} aria-hidden="true" className="shrink-0" /> };
    })}
    items={sorted.map((patient) => {
        const email = z.email().safeParse(patient.email);
        const open = patient.alerts.filter(({ status }) => status === 'open').sort(compareAlerts);
        const closed = patient.alerts.filter(({ status }) => status === 'closed');
        const row = <li key={patient.id} className={panel}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-section font-bold wrap-anywhere"><bdi>{patient.name}</bdi></h2>
              {patient.fake && <span className={cn(pill, 'mt-1 bg-fake-surface text-fake-ink')}>{copy.fake}</span>}
            </div>
            <Level lang={lang} level={patient.light} />
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {patient.phone && <a href={'tel:' + patient.phone} className={action}><Phone size={18} aria-hidden="true" />{copy.call}</a>}
            {email.success && <a href={'mailto:' + encodeURIComponent(email.data).replace('%40', '@')} className={action}>
              <Mail size={18} aria-hidden="true" />{copy.message}
            </a>}
            {chats?.has(patient.id) && <Link href={consoleChatHref(lang, patient.id)} prefetch={false} className={action}>
              <MessageSquare size={18} aria-hidden="true" />{chatCopy[lang].open}
            </Link>}
            {patient.hasPlan && <Link href={recordHref(lang, patient.id)} prefetch={false} className={action}>
              <History size={18} aria-hidden="true" />{historyCopy[lang].record}
            </Link>}
            {patient.caseId && <OpenPlan lang={lang} patient={patient.id} />}
            {!patient.phone && !email.success && <span className="text-caption text-muted-ink">{copy.noContact}</span>}
          </div>
          <section className="mt-4 border-t border-line pt-4" aria-label={copy.timeline}>
            {open.length ? <ul className="divide-y divide-line">
              {open.map((alert) => <TimelineRow key={alert.id} alert={alert} lang={lang} />)}
            </ul> : <p className="text-ui text-muted-ink">{copy.noEvents}</p>}
            {closed.length > 0 && <details className="mt-2">
              <summary className="w-fit min-h-tap cursor-pointer rounded-control py-3 text-ui font-semibold text-brand-deep">{copy.history}</summary>
              <ul className="divide-y divide-line">
                {closed.map((alert) => <TimelineRow key={alert.id} alert={alert} lang={lang} />)}
              </ul>
            </details>}
          </section>
        </li>;
        return { id: patient.id, name: patient.name, tags: [patient.light], row };
      })} />;
}
