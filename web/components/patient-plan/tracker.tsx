import Link from 'next/link';
import { ArrowRight, Check } from 'lucide-react';
import type { planProgress } from '../../lib/patient-plan/progress';
import { screenHref, type ShellLanguage } from '../../lib/shell/routes';
import { cn } from '../../lib/utils';
import { buttonVariants } from '../ui/button';
import { CheckPop, StaggeredItem } from '../ui/motion';
import { trackerCopy } from './copy';

export function PlanTracker({ lang, progress }: { lang: ShellLanguage; progress: NonNullable<ReturnType<typeof planProgress>> }) {
  const copy = trackerCopy[lang];
  const { current } = progress;
  const href = screenHref(current === 'consent' ? 'profile' : current ?? 'home', lang)
    + (current === 'consent' ? '?step=consent' : '');
  const digits = new Intl.NumberFormat(lang, { numberingSystem: lang === 'ar' ? 'arab' : 'latn' });
  const actionClass = buttonVariants({ className: 'w-full justify-between gap-2 text-body' });
  return <section data-tour="plan-tracker" className="rounded-panel border border-line bg-surface p-4 compact:p-5 sm:p-6" aria-labelledby="plan-tracker-heading">
    <div data-tour-detail className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-4">
      <h2 id="plan-tracker-heading" className="text-section font-bold">{copy.title}</h2>
      {current && <p className="text-body font-semibold text-brand tabular-nums">
        {copy.step(digits.format(progress.steps.findIndex(({ id }) => id === current) + 1), digits.format(progress.steps.length))}
      </p>}
    </div>
    <ol className="plan-tracker my-4 grid">
      {progress.steps.map(({ id, status }, index) => (
        <StaggeredItem key={id} index={index} className={cn('plan-tracker-step relative flex min-h-11 items-center gap-3 text-body',
          status === 'current' ? 'font-bold text-brand-deep' : 'text-muted-ink')}>
          <span aria-hidden="true" className={cn('relative z-1 grid size-7 shrink-0 place-items-center rounded-pill border border-line bg-surface text-ui font-semibold tabular-nums',
            status === 'current' && 'border-brand bg-brand text-paper ring-4 ring-brand-soft',
            status === 'done' && 'border-brand-soft bg-brand-soft text-brand-deep')}>
            {status === 'done' ? <CheckPop><Check size={17} /></CheckPop> : digits.format(index + 1)}
          </span>
          <span className="min-w-0 py-1" aria-current={status === 'current' ? 'step' : undefined}>
            {copy.steps[id][0]}<span className="sr-only">{' · ' + copy[status]}</span>
          </span>
        </StaggeredItem>
      ))}
    </ol>
    {current ? <Link href={href} prefetch={false} className={actionClass}>
      {copy.steps[current][1]}<ArrowRight className="directional-icon shrink-0" size={20} aria-hidden="true" />
    </Link> : <>
      <p className="mb-2 text-body text-muted-ink">{copy.unavailable}</p>
      <a href={href} className={actionClass}>{copy.retry}</a>
    </>}
  </section>;
}
