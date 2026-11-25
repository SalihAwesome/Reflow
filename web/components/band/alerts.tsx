import { Activity, TriangleAlert } from 'lucide-react';
import eventTypes from '../../generated/shared/event-types.json';
import { renderTemplate } from '../../lib/messages';
import type { ShellLanguage } from '../../lib/shell/routes';
import type { BandAlertEvent } from '../../lib/band/telemetry';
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

export function BandAlerts({ lang, events, acknowledged, acknowledge }: {
  lang: ShellLanguage; events: readonly BandAlertEvent[]; acknowledged: readonly string[];
  acknowledge: (id: string) => void;
}) {
  const copy = (id: string) => renderTemplate(id, {}, lang);
  const time = new Intl.DateTimeFormat(lang, {
    timeZone: 'Asia/Qatar', hour: 'numeric', minute: '2-digit', numberingSystem: lang === 'ar' ? 'arab' : 'latn',
  });
  return (
    <div aria-live="polite" className="grid gap-3">
      {events.map((event) => {
        if (!Object.hasOwn(alertTemplates, event.type) || acknowledged.includes(event.id)) return null;
        const type = event.type as AlertType;
        const prefix = alertTemplates[type];
        const red = type !== 'shortSleep' && eventTypes.levels.value[type] === 'red';
        const tone = type === 'shortSleep' ? 'border border-line bg-surface text-ink' :
          red ? 'bg-red-surface text-red-ink' : 'bg-amber-surface text-amber-ink';
        const Icon = red ? TriangleAlert : Activity;
        return (
          <article key={event.id} className={'rounded-panel p-4 ' + tone}>
            <div className="flex flex-wrap items-center gap-2 text-ui font-semibold">
              <Icon size={20} aria-hidden="true" />
              {copy(type === 'shortSleep' ? 'band.notice' : red ? 'band.urgent' : 'band.check-in')}
              <time className="ms-auto font-normal" dateTime={new Date(event.timeMs).toISOString()}>{time.format(event.timeMs)}</time>
            </div>
            {event.simulated && <p className="mt-1 text-ui font-medium">{copy('band.simulated')}</p>}
            <h2 className="mt-2 text-section font-bold">{copy(prefix + '.title')}</h2>
            <p className="mt-1 text-body">{copy(type === 'shortSleep' ? 'alerts.heart-rate-too-low.next' : prefix + '.next')}</p>
            <Button variant="inverse" className="mt-3" onClick={() => acknowledge(event.id)}>{copy('band.acknowledge')}</Button>
          </article>
        );
      })}
    </div>
  );
}
