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
  return <section data-tour="plan-tracker" className="rounded-panel border border-line bg-surface p-5" aria-labelledby="plan-tracker-heading">
    <h2 id="plan-tracker-heading" className="text-section font-semibold">{copy.title}</h2>
    <ol className="plan-tracker my-4 grid gap-3">
      {progress.steps.map(({ id, status }, index) => (
        <StaggeredItem key={id} index={index} className={cn('plan-tracker-step relative flex items-center gap-3 text-body',
          status === 'current' ? 'font-semibold text-ink' : 'text-muted-ink')}>
          <span data-status={status} aria-hidden="true" className={cn('board-figures relative z-1 grid size-8 shrink-0 place-items-center rounded-control border border-line-strong bg-surface text-ui font-semibold',
            status === 'current' && 'border-board bg-board text-lamp',
            status === 'done' && 'border-brand bg-brand text-paper')}>
            {status === 'done' ? <CheckPop><Check size={17} /></CheckPop> : digits.format(index + 1)}
          </span>
          <span aria-current={status === 'current' ? 'step' : undefined}>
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
