'use client';

import { CartesianGrid, Line, LineChart, ResponsiveContainer, XAxis, YAxis } from 'recharts';
import { renderTemplate, type TemplateParams } from '../../lib/messages';
import { basisPoints } from '../../lib/band/telemetry';
import type { WearingOffPoint } from '../../lib/band/wearing-off';
import type { ShellLanguage } from '../../lib/shell/routes';
import { Button } from '../ui/button';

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
    <section className="grid min-w-0 gap-3 rounded-panel border border-line bg-surface p-4" aria-labelledby="wearing-off-heading">
      <h2 className="text-section font-bold" id="wearing-off-heading">{copy('title')}</h2>
      {status === 'loading' && <p role="status" className="text-body text-muted-ink">{copy('loading')}</p>}
      {status === 'error' && <div className="grid gap-2">
        <p role="alert" className="text-body text-red-ink">{copy('error')}</p>
        <Button className="justify-self-start" onClick={retry}>{copy('retry')}</Button>
      </div>}
      {status === 'ready' && (latest ? <>
        {(source || latest.timing === 'planned') && <div className="flex flex-wrap gap-x-3 gap-y-1">
          {source && <span className="text-ui font-semibold text-simulated-ink">{copy('simulated')}</span>}
          {latest.timing === 'planned' && <span className="text-ui font-semibold text-muted-ink">{copy('planned')}</span>}
        </div>}
        <p className="text-body font-semibold">{caption}</p>
        <figure className="min-w-0">
          <figcaption className="text-ui text-muted-ink">{copy('share')}</figcaption>
          <div dir="ltr" className="h-56" role="img"
            aria-label={copy('description', { share: Number((latest.tremorShareBps * 100 / basisPoints).toFixed(1)) })}>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={series} margin={{ top: 10, bottom: 4, left: 12, right: 12 }}>
                <CartesianGrid vertical={false} stroke="var(--color-line)" />
                <XAxis dataKey="hours" type="number" domain={[0, 'auto']} reversed={rtl} tickCount={4}
                  tickLine={false} tickFormatter={(value: number) => decimal.format(value)} />
                <YAxis width={64} orientation={rtl ? 'right' : 'left'} tickCount={4} domain={[0, 'auto']} tickLine={false}
                  tickFormatter={(value: number) => percent.format(value / basisPoints)} />
                <Line dataKey="tremorShareBps" type="linear" stroke="var(--color-brand)"
                  strokeWidth={2} strokeDasharray={latest.timing === 'planned' ? '5 4' : undefined}
                  dot={series.length < 12} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <p className="text-center text-ui text-muted-ink">{copy('axis')}</p>
        </figure>
        <p className="text-ui text-muted-ink">{copy('draft')}</p>
      </> : <p className="text-body text-muted-ink">{copy('empty')}</p>)}
    </section>
  );
}
