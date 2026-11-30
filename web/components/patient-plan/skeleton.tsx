import { Message } from '../../lib/messages';
import type { ShellLanguage } from '../../lib/shell/routes';

export function PlanSkeleton({ lang, countdown = false }: { lang: ShellLanguage; countdown?: boolean }) {
  return <div role="status" className="space-y-3">
    <span className="sr-only"><Message id="patient-plan.loading" lang={lang} params={{}} /></span>
    {countdown ? <div aria-hidden="true" className="space-y-3">
      <div className="h-11 w-28 rounded-control bg-brand-on-dark/20" />
      <div className="h-5 w-3/5 rounded-control bg-brand-on-dark/20" />
      <div className="h-5 w-4/5 rounded-control bg-brand-on-dark/20" />
    </div> : <div aria-hidden="true" className="overflow-hidden rounded-panel border border-line bg-surface">
      {['suhoor', 'iftar', 'night'].map((slot) => <div key={slot} className="border-b border-line last:border-b-0">
        <div className="bg-brand-soft px-3 py-2"><div className="h-6 w-24 rounded-control bg-line" /></div>
        <div className="flex items-center gap-3 p-3">
          <div className="size-tap rounded-control bg-brand-soft" />
          <div className="grow space-y-2"><div className="h-5 w-2/5 rounded-control bg-brand-soft" />
            <div className="h-5 w-3/5 rounded-control bg-brand-soft" /></div>
        </div>
      </div>)}
    </div>}
  </div>;
}
