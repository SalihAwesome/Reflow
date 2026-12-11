import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

// What a patient screen shows when there is nothing to list: an icon, one sentence, and the next action.
export function Notice({ Icon, alert = false, action, children }: {
  Icon: LucideIcon; alert?: boolean; action?: ReactNode; children: ReactNode;
}) {
  return <section className="flex flex-col items-center gap-4 rounded-panel border border-line bg-surface px-5 py-8 text-center">
    <span className="grid size-14 place-items-center rounded-pill bg-brand-soft text-brand-deep">
      <Icon size={26} aria-hidden="true" />
    </span>
    <p role={alert ? 'alert' : 'status'} className="text-body text-ink">{children}</p>
    {action}
  </section>;
}
