import Link from 'next/link';
import { ArrowRight, Moon, Sunrise, Sunset, Watch } from 'lucide-react';
import type demoPreview from '../../generated/seed/fake-shell-preview.json';
import { Message } from '../../lib/messages';
import { shellCopy } from '../../lib/shell/copy';
import { screenHref, type ShellLanguage } from '../../lib/shell/routes';
import { cn } from '../../lib/utils';
import { buttonVariants } from '../ui/button';
import { StatusTag } from './status-tag';

const slots = [
  { id: 'suhoor', Icon: Sunrise },
  { id: 'iftar', Icon: Sunset },
  { id: 'night', Icon: Moon },
] as const;

export function HomeSample({
  lang,
  preview,
}: {
  lang: ShellLanguage;
  preview: typeof demoPreview | null;
}) {
  const copy = shellCopy[lang];
  const activeSlot = slots.find(({ id }) => id === preview?.nextSlot);
  if (!preview || !activeSlot) {
    return (
      <>
        <h1 className="text-title font-semibold">{copy.brand}</h1>
        <section className="mt-5 rounded-panel border border-line bg-surface p-4 sm:p-5">
          <p className="text-body text-muted-ink">{copy.homeEmpty}</p>
          <Link href={screenHref('profile', lang)} className={buttonVariants({ className: 'mt-4 w-full justify-between text-body' })}>
            {copy.editProfile}
            <ArrowRight className="directional-icon shrink-0" size={20} aria-hidden="true" />
          </Link>
        </section>
      </>
    );
  }
  const patient = preview.patient[lang];
  const day = lang === 'ar' ? `يوم ${patient}` : `${patient}’s day`;
  const { id: nextSlot, Icon: NextSlotIcon } = activeSlot;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-title font-semibold">{copy.brand}</h1>
          <p className="text-body text-muted-ink">{day}</p>
        </div>
        <StatusTag kind="fake" lang={lang} />
      </div>
      <section aria-labelledby="next-dose" className="on-board rounded-panel bg-board p-5 text-board-ink shadow-panel">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="next-dose" className="text-section font-semibold">{copy.nextDose}</h2>
          <span className="flex items-center gap-2 text-body font-semibold text-board-muted">
            <NextSlotIcon size={23} aria-hidden="true" />
            {copy[nextSlot]}
          </span>
        </div>
        <div className="mt-4">
          <p className="board-figures text-countdown font-semibold tabular-nums text-lamp">
            <Message id="shell.previewCountdown" params={preview.countdown} lang={lang} />
          </p>
          <p className="mt-1 text-body text-board-muted">{copy.countdownPreview}</p>
        </div>
        <Link
          href={screenHref('plan', lang)}
          className={cn(buttonVariants({ variant: 'inverse' }), 'mt-5 w-full justify-between text-body')}
        >
          {copy.viewPlan}
          <ArrowRight className="directional-icon" size={20} aria-hidden="true" />
        </Link>
      </section>
      <section aria-labelledby="daily-schedule">
        <h2 id="daily-schedule" className="text-section font-semibold">{copy.daySchedule}</h2>
        <ol className="mt-3 grid grid-cols-3 rounded-panel border border-line bg-surface">
          {slots.map(({ id, Icon }) => (
            <li
              key={id}
              className={cn(
                'shell-divider flex min-w-0 flex-col items-center gap-1 px-1 py-3 text-body font-semibold',
                id === nextSlot ? 'text-ink' : 'text-muted-ink',
              )}
            >
              <span className={cn('grid size-9 place-items-center rounded-pill', id === nextSlot && 'bg-brand-soft')}>
                <Icon size={22} aria-hidden="true" />
              </span>
              {copy[id]}
              {id === nextSlot && <span className="text-caption">{copy.upcoming}</span>}
            </li>
          ))}
        </ol>
      </section>
      <Link
        href={screenHref('devices', lang)}
        className="press-feedback flex min-h-tap flex-wrap items-center gap-x-3 gap-y-1 rounded-panel border border-line bg-surface px-4 py-3 hover:bg-brand-soft active:bg-brand-soft"
      >
        <Watch className="shrink-0 text-brand" size={22} aria-hidden="true" />
        <span className="grow text-body font-semibold">{copy.screens.devices[0]}</span>
        <StatusTag kind="simulated" lang={lang} />
        <ArrowRight className="directional-icon shrink-0 text-brand" size={18} aria-hidden="true" />
      </Link>
    </div>
  );
}
