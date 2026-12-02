'use client';

import { Activity, FlaskConical, HeartPulse } from 'lucide-react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, XAxis, YAxis } from 'recharts';
import type { Summary } from '../../lib/band/telemetry';
import { basisPoints } from '../../lib/band/telemetry';
import { scheduledDay } from '../../lib/band/schedule';
import { renderTemplate } from '../../lib/messages';
import type { ShellLanguage } from '../../lib/shell/routes';

const axisTick = { fill: 'var(--color-muted-ink)', fontSize: 14 };

export function BandTrends({ lang, timeMs, summaries, simulated }: {
  lang: ShellLanguage; timeMs: number; summaries: readonly Summary[]; simulated: boolean | null;
}) {
  const copy = (id: string) => renderTemplate(id, {}, lang);
  const today = scheduledDay(timeMs);
  const points = summaries.filter((item) => scheduledDay(item.timeMs) === today &&
    (simulated === null || simulated === item.simulated)).sort((a, b) => a.timeMs - b.timeMs);
  const values = points.map(({ timeMs, heartRateBpm, tremorShareBps }) => ({ timeMs, heartRateBpm, tremorShare: tremorShareBps / basisPoints }));
  const latest = values.at(-1);
  const numberingSystem = lang === 'ar' ? 'arab' : 'latn';
  const number = new Intl.NumberFormat(lang, { numberingSystem });
  const percent = new Intl.NumberFormat(lang, { style: 'percent', maximumFractionDigits: 1, numberingSystem });
  const time = new Intl.DateTimeFormat(lang, { timeZone: 'Asia/Qatar', hour: 'numeric', minute: '2-digit', numberingSystem });
  const hasBoth = simulated === null && new Set(points.map((item) => item.simulated)).size > 1;
  return (
    <section className="space-y-3" aria-labelledby="band-trend">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 id="band-trend" className="text-section font-semibold">{copy('band.trend')}</h2>
        {(simulated === true || points.some((point) => point.simulated)) && !hasBoth &&
          <p className="inline-flex items-center gap-1 rounded-pill bg-simulated-surface px-2 py-1 text-caption font-semibold text-simulated-ink">
            <FlaskConical size={15} aria-hidden="true" />{copy('band.simulated')}
          </p>}
      </div>
      {latest ? (
        <div className="divide-y divide-line overflow-hidden rounded-panel border border-line bg-surface">
          {(['heartRateBpm', 'tremorShare'] as const).map((key) => {
            const isPulse = key === 'heartRateBpm';
            const Icon = isPulse ? HeartPulse : Activity;
            const title = copy(isPulse ? 'band.pulse' : 'band.tremor');
            const format = (value: number) => isPulse ? number.format(value) : percent.format(value);
            const reading = latest[key];
            const chartPoints = hasBoth ? points.filter((point) => !point.simulated).map((point) => ({
              timeMs: point.timeMs, heartRateBpm: point.heartRateBpm, tremorShare: point.tremorShareBps / basisPoints,
            })) : values;
            const last = chartPoints.at(-1);
            const readingToShow = last?.[key] ?? (hasBoth ? null : reading);
            return (
              <figure key={key} className="min-w-0 px-4 py-3">
                <figcaption className="flex items-center gap-3">
                  <Icon size={22} strokeWidth={1.75} aria-hidden="true" className="shrink-0 text-brand" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-body font-semibold">{title}</span>
                    {last && <time className="board-figures block text-ui text-muted-ink" dateTime={new Date(last.timeMs).toISOString()}>
                      {time.format(last.timeMs)}
                    </time>}
                  </span>
                  <span className="board-figures shrink-0 text-time font-semibold tabular-nums">{readingToShow == null ? '—' : format(readingToShow)}</span>
                </figcaption>
                <div dir="ltr" className="board-figures mt-3 h-36 text-caption" role="img" aria-label={title}>
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chartPoints} margin={{ top: 6, bottom: 4, left: 0, right: 10 }}>
                      <CartesianGrid vertical={false} stroke="var(--color-line)" />
                      <XAxis dataKey="timeMs" type="number" domain={['dataMin', 'dataMax']} tickFormatter={(value: number) => time.format(value)}
                        tickCount={3} tickLine={false} minTickGap={18} axisLine={{ stroke: 'var(--color-line-strong)' }} tick={axisTick} />
                      <YAxis width={40} tickCount={3} tickLine={false} axisLine={false} tickFormatter={format} tick={axisTick} />
                      <Line dataKey={key} type="linear" stroke="var(--color-brand)" strokeWidth={2} isAnimationActive={false}
                        dot={chartPoints.length < 12 && { r: 3, fill: 'var(--color-brand)', stroke: 'var(--color-surface)', strokeWidth: 1.5 }}
                        activeDot={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </figure>
            );
          })}
        </div>
      ) : (
        <p className="rounded-panel border border-line bg-surface px-4 py-3 text-body text-muted-ink">{copy('band.empty')}</p>
      )}
    </section>
  );
}
