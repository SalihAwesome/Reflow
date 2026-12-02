import { Message } from '../../lib/messages';
import type { ShellLanguage } from '../../lib/shell/routes';

const block = 'rounded-control bg-line/60';
const boardBlock = 'rounded-control bg-board-muted/20';

export function PlanSkeleton({ lang, countdown = false }: { lang: ShellLanguage; countdown?: boolean }) {
  return <div role="status" className="space-y-3">
    <span className="sr-only"><Message id="patient-plan.loading" lang={lang} params={{}} /></span>
    {countdown ? <div aria-hidden="true" className="space-y-4">
      <div className={'h-14 w-44 ' + boardBlock} />
      <div className="divide-y divide-board-line border-y border-board-line">
        {['first', 'second'].map((row) => <div key={row} className="flex items-center justify-between gap-3 py-3">
          <div className={'h-5 w-2/5 ' + boardBlock} />
          <div className={'h-5 w-1/5 ' + boardBlock} />
        </div>)}
      </div>
    </div> : <div aria-hidden="true" className="overflow-hidden rounded-panel border border-line bg-surface">
      {['suhoor', 'iftar', 'night'].map((slot) => <div key={slot} className="border-b border-line last:border-b-0">
        <div className="flex items-center gap-2 border-b border-line bg-canvas px-4 py-2">
          <div className={'size-5 ' + block} />
          <div className={'h-5 w-20 ' + block} />
        </div>
        <div className="flex items-center gap-3 px-4 py-3">
          <div className={'size-12 shrink-0 ' + block} />
          <div className="grow space-y-2">
            <div className={'h-5 w-2/5 ' + block} />
            <div className={'h-4 w-1/4 ' + block} />
          </div>
          <div className={'h-7 w-16 shrink-0 ' + block} />
        </div>
      </div>)}
    </div>}
  </div>;
}
