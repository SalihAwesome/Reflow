import { Activity, FlaskConical, Moon, TriangleAlert } from 'lucide-react';
import eventTypes from '../../generated/shared/event-types.json';
import { renderTemplate } from '../../lib/messages';
import type { ShellLanguage } from '../../lib/shell/routes';
import type { BandAlertEvent } from '../../lib/band/telemetry';
import { cn } from '../../lib/utils';
import { Button } from '../ui/button';

const alertTemplates = {
  sos: 'alerts.sos',
  fall: 'alerts.fall',
  seizure: 'alerts.seizure',
  lowSugarWarning: 'alerts.low-sugar-warning',
  heartRateTooLow: 'alerts.heart-rate-too-low',
  wearingOff: 'alerts.wearing-off',
  shortSleep: 'band.short-sleep',
} as const;
type AlertType = keyof typeof alertTemplates;

const levels = {
  red: { Icon: TriangleAlert, tile: 'bg-red-strong text-paper', label: 'band.urgent' },
  amber: { Icon: Activity, tile: 'bg-amber-surface text-amber-ink', label: 'band.check-in' },
  notice: { Icon: Moon, tile: 'bg-unscheduled-surface text-unscheduled-ink', label: 'band.notice' },
};

export function BandAlerts({ lang, events, acknowledged, acknowledge }: {
  lang: ShellLanguage; events: readonly BandAlertEvent[]; acknowledged: readonly string[];
  acknowledge: (id: string) => void;
}) {
  const copy = (id: string) => renderTemplate(id, {}, lang);
  const time = new Intl.DateTimeFormat(lang, {
    timeZone: 'Asia/Qatar', hour: 'numeric', minute: '2-digit', numberingSystem: lang === 'ar' ? 'arab' : 'latn',
  });
  const visible = events.filter((event) => Object.hasOwn(alertTemplates, event.type) && !acknowledged.includes(event.id));
  return (
    <div aria-live="polite">
      {visible.length > 0 && <ul className="divide-y divide-line overflow-hidden rounded-panel border border-line bg-surface">
        {visible.map((event) => {
          const type = event.type as AlertType;
          const prefix = alertTemplates[type];
          const level = type === 'shortSleep' ? 'notice' : eventTypes.levels.value[type] === 'red' ? 'red' : 'amber';
          const { Icon, tile, label } = levels[level];
          return (
            <li key={event.id} className={cn('flex items-start gap-3 px-4 py-4', level === 'red' && 'bg-red-surface')}>
              <span className={cn('grid size-10 shrink-0 place-items-center rounded-control', tile)}>
                <Icon size={22} aria-hidden="true" />
              </span>
              <article className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <p className={cn('text-ui font-semibold', level === 'red' ? 'text-red-ink' : level === 'amber' ? 'text-amber-ink' : 'text-muted-ink')}>
                    {copy(label)}
                  </p>
                  <time className="board-figures text-ui text-muted-ink" dateTime={new Date(event.timeMs).toISOString()}>{time.format(event.timeMs)}</time>
                </div>
                <h2 className={cn('text-section font-semibold', level === 'red' && 'text-red-ink')}>{copy(prefix + '.title')}</h2>
                <p className="text-body">{copy(type === 'shortSleep' ? 'alerts.heart-rate-too-low.next' : prefix + '.next')}</p>
                {event.simulated && <p className="inline-flex items-center gap-1 rounded-pill bg-simulated-surface px-2 py-1 text-caption font-semibold text-simulated-ink">
                  <FlaskConical size={15} aria-hidden="true" />{copy('band.simulated')}
                </p>}
                <div className="pt-2">
                  <Button variant="outline" onClick={() => acknowledge(event.id)}>{copy('band.acknowledge')}</Button>
                </div>
              </article>
            </li>
          );
        })}
      </ul>}
    </div>
  );
}
