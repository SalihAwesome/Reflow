'use client';

import { CartesianGrid, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis } from 'recharts';
import { glucoseLimits, inUnit, type GlucoseReading } from '../../lib/daily-use/history';
import { formatCount, formatDay, formatTime, historyCopy } from '../../lib/daily-use/history-copy';
import type { ShellLanguage } from '../../lib/shell/routes';

type Point = GlucoseReading & { shown: number };

// A reading outside the limits differs in shape as well as colour.
function Mark({ cx, cy, payload }: { cx?: number; cy?: number; payload?: Point }) {
  if (cx === undefined || cy === undefined || !payload) return null;
  return payload.range === 'within'
    ? <circle cx={cx} cy={cy} r={5} fill="var(--color-brand)" stroke="var(--color-surface)" strokeWidth={2} />
    : <path d={`M ${cx} ${cy - 7} L ${cx + 7} ${cy} L ${cx} ${cy + 7} L ${cx - 7} ${cy} Z`}
        fill="var(--color-red-ink)" stroke="var(--color-surface)" strokeWidth={2} />;
}

export function GlucoseChart({ readings, from, until, lang }: {
  readings: readonly GlucoseReading[]; from: number; until: number; lang: ShellLanguage;
}) {
  const copy = historyCopy[lang];
  const unit = readings[readings.length - 1].unit;
  const points: Point[] = readings.map((reading) => ({ ...reading, shown: inUnit(reading, unit) }));
  const { low, high } = glucoseLimits(unit);
  const values = points.map(({ shown }) => shown);
  const amount = (value: number) => formatCount(value, lang) + ' ' + unit;
  const step = unit === 'mg/dL' ? 100 : 5;
  const steps = Math.floor(Math.max(high, ...values) / step) + 1;
  const shortDay = (value: number) => formatDay(value, lang, { day: 'numeric', month: 'short' });

  return <figure className="space-y-3">
    <dl className="flex flex-wrap gap-x-8 gap-y-2 text-body">
      {([[copy.lowest, Math.min(...values)], [copy.highest, Math.max(...values)]] as const).map(([label, value]) => <div key={label}>
        <dt className="text-muted-ink">{label}</dt>
        <dd className="text-section font-bold tabular-nums"><bdi>{amount(value)}</bdi></dd>
      </div>)}
    </dl>
    <div dir="ltr" role="img" className="h-64"
      aria-label={`${copy.readings}: ${formatCount(points.length, lang)}. ${copy.lowest} ${amount(Math.min(...values))}. ${copy.highest} ${amount(Math.max(...values))}.`}>
      <ResponsiveContainer width="100%" height="100%">
        <ScatterChart margin={{ top: 12, bottom: 4, left: 0, right: 14 }}>
          <CartesianGrid vertical={false} stroke="var(--color-line)" />
          <XAxis dataKey="time" type="number" domain={[from, until]} tickFormatter={shortDay} tickLine={false}
            ticks={[0, 1, 2, 3].map((part) => from + (until - from) * part / 3)} padding={{ left: 28, right: 28 }} stroke="var(--color-muted-ink)" />
          <YAxis dataKey="shown" type="number" domain={[0, steps * step]} width={44} tickLine={false}
            ticks={Array.from({ length: steps + 1 }, (_, index) => index * step)} axisLine={false}
            tickFormatter={(value: number) => formatCount(value, lang)} stroke="var(--color-muted-ink)" />
          {[low, high].map((limit) => <ReferenceLine key={limit} y={limit} stroke="var(--color-red-ink)" strokeDasharray="5 5"
            label={{ value: formatCount(limit, lang), position: 'insideBottomLeft', fill: 'var(--color-red-ink)' }} />)}
          <Tooltip cursor={{ stroke: 'var(--color-line)' }} isAnimationActive={false} content={({ payload }) => {
            const point = payload?.[0]?.payload as Point | undefined;
            return point ? <div dir={lang === 'ar' ? 'rtl' : 'ltr'} className="rounded-control border border-line bg-surface p-3 text-ui shadow-panel">
              <p className="text-body font-bold tabular-nums"><bdi>{formatCount(point.value, lang)} {point.unit}</bdi></p>
              <p>{copy[point.range]}</p>
              <p className="text-muted-ink">{formatDay(point.time, lang)} {formatTime(point.time, lang)}</p>
            </div> : null;
          }} />
          <Scatter data={points} shape={<Mark />} isAnimationActive={false} />
        </ScatterChart>
      </ResponsiveContainer>
    </div>
    <figcaption className="text-body text-muted-ink">{copy.limits}</figcaption>
  </figure>;
}
