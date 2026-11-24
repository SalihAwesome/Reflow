'use client';

import { Activity, HeartPulse } from 'lucide-react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, XAxis, YAxis } from 'recharts';
import type { Summary } from '../../lib/band/telemetry';
import { basisPoints } from '../../lib/band/telemetry';
import { scheduledDay } from '../../lib/band/schedule';
import { renderTemplate } from '../../lib/messages';
import type { ShellLanguage } from '../../lib/shell/routes';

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
    <section className="grid gap-3" aria-labelledby="band-trend">
      <h2 id="band-trend" className="text-section font-bold">{copy('band.trend')}</h2>
      {(simulated === true || points.some((point) => point.simulated)) && !hasBoth &&
        <p className="text-ui font-semibold text-simulated-ink">{copy('band.simulated')}</p>}
      {latest ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {(['heartRateBpm', 'tremorShare'] as const).map((key) => {
            const isPulse = key === 'heartRateBpm';
            const Icon = isPulse ? HeartPulse : Activity;
            const title = copy(isPulse ? 'band.pulse' : 'band.tremor');
            const format = (value: number) => isPulse ? number.format(value) : percent.format(value);
            const reading = latest[key];
            const chartPoints = hasBoth ? points.filter((point) => !point.simulated).map((point) => ({
              timeMs: point.timeMs, heartRateBpm: point.heartRateBpm, tremorShare: point.tremorShareBps / basisPoints,
            })) : values;
            const readingToShow = chartPoints.at(-1)?.[key] ?? (hasBoth ? null : reading);
            return (
              <figure key={key} className="min-w-0 rounded-panel border border-line bg-surface p-4">
                <figcaption className="flex items-center gap-2 text-body font-semibold">
                  <Icon size={21} aria-hidden="true" className="text-brand" />{title}
                </figcaption>
                <p className="mt-1 text-section font-bold tabular-nums">{readingToShow == null ? '—' : format(readingToShow)}</p>
                <div dir="ltr" className="mt-3 h-36" role="img" aria-label={title}>
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chartPoints} margin={{ top: 6, bottom: 4, left: 0, right: 10 }}>
                      <CartesianGrid vertical={false} stroke="var(--color-line)" />
                      <XAxis dataKey="timeMs" type="number" domain={['dataMin', 'dataMax']} tickFormatter={(value: number) => time.format(value)} tickCount={3} tickLine={false} minTickGap={18} />
                      <YAxis width={40} tickCount={3} tickLine={false} tickFormatter={format} />
                      <Line dataKey={key} type="linear" stroke="var(--color-brand)" strokeWidth={2} isAnimationActive={false} dot={chartPoints.length < 12} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </figure>
            );
          })}
        </div>
      ) : (
        <p className="rounded-panel border border-line bg-surface p-4 text-body text-muted-ink">{copy('band.empty')}</p>
      )}
    </section>
  );
}
