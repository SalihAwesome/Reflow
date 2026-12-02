import { Message, renderTemplate } from '../../lib/messages';
import type { PharmacyMetrics, RamadanSummaryData } from '../../lib/ramadan/model';
import type { ShellLanguage } from '../../lib/shell/routes';

function number(lang: ShellLanguage, value: number) {
  return new Intl.NumberFormat(lang, {
    numberingSystem: lang === 'ar' ? 'arab' : 'latn',
  }).format(value);
}

export function PharmacyFigures({ lang, metrics }: { lang: ShellLanguage; metrics: PharmacyMetrics }) {
  return <section aria-labelledby="pharmacy-activity" className="overflow-hidden rounded-panel border border-line bg-surface">
    <h2 id="pharmacy-activity" className="border-b border-line px-4 py-3 text-section font-semibold">
      <Message id="ramadan.pharmacy" lang={lang} params={{}} />
    </h2>
    <dl className="divide-y divide-line">
      <div className="flex items-baseline justify-between gap-4 px-4 py-3">
        <dt className="text-ui text-muted-ink">{renderTemplate('ramadan.approved-count', {}, lang)}</dt>
        <dd className="board-figures text-time font-semibold tabular-nums">{number(lang, metrics.approvedPlans)}</dd>
      </div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-3">
        <dt className="text-ui text-muted-ink"><Message id="ramadan.review-time" lang={lang} params={{}} /></dt>
        <dd className="board-figures text-body font-semibold tabular-nums">
          {metrics.averageReviewMinutes === null
            ? <Message id="ramadan.no-reviews" lang={lang} params={{}} />
            : <Message id="ramadan.minutes" lang={lang} params={{ count: metrics.averageReviewMinutes }} />}
        </dd>
      </div>
      <div className="flex items-baseline justify-between gap-4 px-4 py-3">
        <dt className="text-ui text-muted-ink"><Message id="ramadan.closed-alerts" lang={lang} params={{}} /></dt>
        <dd className="board-figures text-time font-semibold tabular-nums">{number(lang, metrics.handledAlerts)}</dd>
      </div>
    </dl>
  </section>;
}

export function SummaryFigures({ lang, summary }: { lang: ShellLanguage; summary: RamadanSummaryData }) {
  return <dl className="divide-y divide-line">
    {([
      ['ramadan.taken', summary.taken],
      ['ramadan.not-taken', summary.notTaken],
      ['ramadan.alerts', summary.alerts],
    ] as const).map(([id, value]) => <div key={id} className="flex items-baseline justify-between gap-4 py-3">
      <dt className="text-body text-muted-ink"><Message id={id} lang={lang} params={{}} /></dt>
      <dd className="board-figures text-time font-semibold tabular-nums">{number(lang, value)}</dd>
    </div>)}
  </dl>;
}

export function ReportPeriod({ lang, firstDay, lastDay }: {
  lang: ShellLanguage; firstDay: string; lastDay: string;
}) {
  const format = new Intl.DateTimeFormat(lang, {
    timeZone: 'Asia/Qatar', day: 'numeric', month: 'short', year: 'numeric',
  });
  return <p className="board-figures text-ui text-muted-ink">
    <time dateTime={firstDay}>{format.format(new Date(firstDay))}</time>
    {' – '}
    <time dateTime={lastDay}>{format.format(new Date(lastDay))}</time>
  </p>;
}
