import { ChevronDown, CircleAlert, CircleCheck, Droplet } from 'lucide-react';
import {
  doseStatus, doseTotals, glucoseReadings, type CheckInEntry, type HistoryDay, type HistoryDose,
} from '../../lib/daily-use/history';
import { formatCount, formatDay, formatTime, historyCopy } from '../../lib/daily-use/history-copy';
import type { LoadedRecord } from '../../lib/daily-use/record';
import { Message } from '../../lib/messages';
import type { ShellLanguage } from '../../lib/shell/routes';
import { DoseStatusLabel } from './dose-status';
import { GlucoseChart } from './glucose-chart';

const panel = 'rounded-panel border border-line bg-surface p-4 sm:p-5';
const dayTime = (date: string) => Date.parse(date + 'T12:00:00Z');

function DoseRow({ dose, now, lang }: { dose: HistoryDose; now: number; lang: ShellLanguage }) {
  return <li className="grid gap-1 py-3 sm:flex sm:items-baseline sm:justify-between sm:gap-4">
    <span className="min-w-0 wrap-anywhere">
      <bdi className="font-semibold">{dose.line.name}</bdi>{' '}
      <time dateTime={new Date(dose.time).toISOString()} className="whitespace-nowrap tabular-nums text-muted-ink">{formatTime(dose.time, lang)}</time>
    </span>
    <DoseStatusLabel status={doseStatus(dose, now)} takenAt={dose.log?.taken_at} lang={lang} />
  </li>;
}

function CheckInRow({ entry, range, lang }: {
  entry: CheckInEntry; range: 'low' | 'high' | 'within' | undefined; lang: ShellLanguage;
}) {
  const copy = historyCopy[lang];
  const Icon = range === 'within' ? CircleCheck : CircleAlert;
  return <li className="space-y-1 py-3">
    <p className="flex flex-wrap items-baseline justify-between gap-x-4">
      <span className="inline-flex items-center gap-2 font-semibold">
        <Droplet size={18} aria-hidden="true" className="shrink-0 text-brand" />
        {entry.value === null || !entry.unit ? <Message id="daily-use.check-in" lang={lang} params={{}} />
          : <bdi className="tabular-nums">{formatCount(entry.value, lang)} {entry.unit}</bdi>}
      </span>
      <time dateTime={entry.occurredAt} className="tabular-nums text-muted-ink">{formatTime(Date.parse(entry.occurredAt), lang)}</time>
    </p>
    {range && <p className={range === 'within' ? 'flex items-center gap-1.5 text-muted-ink' : 'flex items-center gap-1.5 font-semibold text-red-ink'}>
      <Icon size={18} aria-hidden="true" className="shrink-0" />{copy[range]}
    </p>}
    {(entry.symptoms.length > 0 || entry.brokeFast) && <ul className="flex flex-wrap gap-2">
      {entry.symptoms.map((symptom) => <li key={symptom} className="rounded-pill bg-red-surface px-3 text-red-ink">
        <Message id={'daily-use.symptom.' + symptom} lang={lang} params={{}} />
      </li>)}
      {entry.brokeFast && <li className="rounded-pill bg-amber-surface px-3 text-amber-ink">{copy.brokeFast}</li>}
    </ul>}
  </li>;
}

function Day({ day, open, now, ranges, lang }: {
  day: HistoryDay; open: boolean; now: number; ranges: ReadonlyMap<string, 'low' | 'high' | 'within'>; lang: ShellLanguage;
}) {
  const copy = historyCopy[lang];
  const { taken, finished } = doseTotals([day], now);
  const count = finished === 0 ? copy.noneDue : finished < day.doses.length ? copy.dayTakenSoFar : copy.dayTaken;
  return <details open={open} className="group rounded-panel border border-line bg-surface px-4">
    <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 py-2">
      <span className="min-w-0 flex-1">
        <time dateTime={day.date} className="block font-semibold">{formatDay(dayTime(day.date), lang)}</time>
        {day.doses.length > 0 && <span className="block tabular-nums text-muted-ink">
          {count.replace('{taken}', formatCount(taken, lang)).replace('{total}', formatCount(finished, lang))}
        </span>}
      </span>
      <ChevronDown size={20} aria-hidden="true" className="shrink-0 text-brand group-open:rotate-180 print:hidden" />
    </summary>
    <ul className="divide-y divide-line border-t border-line">
      {day.doses.map((dose) => <DoseRow key={dose.id} dose={dose} now={now} lang={lang} />)}
      {day.checkIns.map((entry) => <CheckInRow key={entry.id} entry={entry} range={ranges.get(entry.id)} lang={lang} />)}
    </ul>
  </details>;
}

export function RecordHistory({ loaded: { at, days }, from, lang }: { loaded: LoadedRecord; from: number; lang: ShellLanguage }) {
  const copy = historyCopy[lang];
  const totals = doseTotals(days, at);
  const readings = glucoseReadings(days);
  const ranges = new Map(readings.map(({ id, range }) => [id, range]));
  return <div className="space-y-6 text-body">
    {totals.finished > 0 && <section aria-labelledby="history-doses" className={panel}>
      <h2 id="history-doses" className="text-section font-bold">{copy.doses}</h2>
      <dl className="mt-3 grid grid-cols-3 divide-x divide-line">
        {(['taken', 'not-taken', 'unrecorded'] as const).map((status) => <div key={status} className="px-3 first:ps-0 last:pe-0">
          <dd className="text-title font-bold tabular-nums">{formatCount(totals[status], lang)}</dd>
          <dt className="text-muted-ink">{copy.status[status]}</dt>
        </div>)}
      </dl>
    </section>}
    <section aria-labelledby="history-readings" className={panel + ' space-y-3'}>
      <h2 id="history-readings" className="text-section font-bold">{copy.readings}</h2>
      {readings.length > 0 ? <GlucoseChart readings={readings} from={from} until={at} lang={lang} />
        : <p className="text-muted-ink">{copy.noReadings}</p>}
    </section>
    <section aria-labelledby="history-days" className="space-y-3">
      <h2 id="history-days" className="text-section font-bold">{copy.days}</h2>
      {days.map((day, index) => <Day key={day.date} day={day} open={index === 0} now={at} ranges={ranges} lang={lang} />)}
    </section>
  </div>;
}
