'use client';

import { CalendarClock, FlaskConical } from 'lucide-react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, XAxis, YAxis } from 'recharts';
import { renderTemplate, type TemplateParams } from '../../lib/messages';
import { basisPoints } from '../../lib/band/telemetry';
import type { WearingOffPoint } from '../../lib/band/wearing-off';
import type { ShellLanguage } from '../../lib/shell/routes';
import { Button } from '../ui/button';

const axisTick = { fill: 'var(--color-muted-ink)', fontSize: 14 };

export function WearingOffCurve({ lang, points, simulated, status, retry }: {
  lang: ShellLanguage;
  points: readonly WearingOffPoint[];
  simulated: boolean | null;
  status: 'loading' | 'ready' | 'error';
  retry: () => void;
}) {
  const copy = (id: string, params: TemplateParams = {}) => renderTemplate('wearing-off.' + id, params, lang);
  const source = simulated ?? !points.some((point) => !point.simulated);
  const matching = points.filter((point) => point.simulated === source);
  const latest = matching.at(-1);
  const series = latest ? matching.filter((point) => point.lineId === latest.lineId && point.doseAtMs === latest.doseAtMs) : [];
  const hours = Number(latest?.hours.toFixed(1) ?? 0);
  const slot = latest?.slot;
  let caption = copy('after-dose', { hours });
  if (slot === 'suhoor') caption = copy('after-suhoor', { hours });
  else if (slot) caption = copy('after-slot', { hours, slot });
  const rtl = lang === 'ar';
  const numberingSystem = lang === 'ar' ? 'arab' : 'latn';
  const decimal = new Intl.NumberFormat(lang, { maximumFractionDigits: 1, numberingSystem });
  const percent = new Intl.NumberFormat(lang, { style: 'percent', maximumFractionDigits: 1, numberingSystem });

  return (
    <section className="space-y-3" aria-labelledby="wearing-off-heading">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 className="text-section font-semibold" id="wearing-off-heading">{copy('title')}</h2>
        {status === 'ready' && latest && (source || latest.timing === 'planned') && <div className="flex flex-wrap gap-2">
          {source && <span className="inline-flex items-center gap-1 rounded-pill bg-simulated-surface px-2 py-1 text-caption font-semibold text-simulated-ink">
            <FlaskConical size={15} aria-hidden="true" />{copy('simulated')}
          </span>}
          {latest.timing === 'planned' && <span className="inline-flex items-center gap-1 rounded-pill bg-unscheduled-surface px-2 py-1 text-caption font-semibold text-unscheduled-ink">
            <CalendarClock size={15} aria-hidden="true" />{copy('planned')}
          </span>}
        </div>}
      </div>
      <div className="min-w-0 overflow-hidden rounded-panel border border-line bg-surface">
        {status === 'loading' && <div role="status" className="space-y-3 px-4 py-4">
          <span className="sr-only">{copy('loading')}</span>
          <div aria-hidden="true" className="h-6 w-3/5 rounded-control bg-line/60" />
          <div aria-hidden="true" className="h-56 rounded-control bg-line/60" />
        </div>}
        {status === 'error' && <div className="space-y-3 px-4 py-4">
          <p role="alert" className="text-body text-red-ink">{copy('error')}</p>
          <Button variant="outline" onClick={retry}>{copy('retry')}</Button>
        </div>}
        {status === 'ready' && (latest ? <div className="divide-y divide-line">
          <p className="px-4 py-3 text-body font-semibold">{caption}</p>
          <figure className="min-w-0 space-y-2 px-4 py-4">
            <figcaption className="text-ui text-muted-ink">{copy('share')}</figcaption>
            <div dir="ltr" className="board-figures h-56 text-caption" role="img"
              aria-label={copy('description', { share: Number((latest.tremorShareBps * 100 / basisPoints).toFixed(1)) })}>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={series} margin={{ top: 10, bottom: 4, left: 12, right: 12 }}>
                  <CartesianGrid vertical={false} stroke="var(--color-line)" />
                  <XAxis dataKey="hours" type="number" domain={[0, 'auto']} reversed={rtl} tickCount={4}
                    tickLine={false} axisLine={{ stroke: 'var(--color-line-strong)' }} tick={axisTick}
                    tickFormatter={(value: number) => decimal.format(value)} />
                  <YAxis width={64} orientation={rtl ? 'right' : 'left'} tickCount={4} domain={[0, 'auto']} tickLine={false}
                    axisLine={false} tick={axisTick} tickFormatter={(value: number) => percent.format(value / basisPoints)} />
                  <Line dataKey="tremorShareBps" type="linear" stroke="var(--color-brand)"
                    strokeWidth={2} strokeDasharray={latest.timing === 'planned' ? '5 4' : undefined}
                    dot={series.length < 12 && { r: 3, fill: 'var(--color-brand)', stroke: 'var(--color-surface)', strokeWidth: 1.5 }}
                    activeDot={false} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <p className="text-center text-ui text-muted-ink">{copy('axis')}</p>
          </figure>
          <p className="px-4 py-3 text-ui text-muted-ink">{copy('draft')}</p>
        </div> : <p className="px-4 py-3 text-body text-muted-ink">{copy('empty')}</p>)}
      </div>
    </section>
  );
}
