import type { ReactNode } from 'react';
import Link from 'next/link';
import { Bell, ClipboardList, Globe2, Stethoscope, UserRound } from 'lucide-react';
import { monitorMarkup } from '../../lib/monitoring/copy';
import { alertsHref, monitorHref } from '../../lib/monitoring/routes';
import { shellCopy } from '../../lib/shell/copy';
import { screenHref, type ScreenId, type ShellLanguage } from '../../lib/shell/routes';
import { cn } from '../../lib/utils';
import { TourLaunch } from '../tour/launch';
import { RouteMotion } from '../ui/motion';
import { BrandMark } from './brand-mark';
import { PatientNavigation } from './patient-navigation';

type FrameProps = {
  lang: ShellLanguage;
  screen: ScreenId;
  consoleSubpage?: { alternateHref: string; monitoring?: boolean; inbox?: boolean };
  consoleTour?: boolean;
  alternateHref?: string;
  children: ReactNode;
};

export function ShellFrame({ lang, screen, consoleSubpage, consoleTour, alternateHref, children }: FrameProps) {
  const copy = shellCopy[lang];
  const otherLanguage = lang === 'en' ? 'ar' : 'en';
  const isConsole = screen === 'console';
  const isProfile = screen === 'profile';
  const languageHref = alternateHref ?? consoleSubpage?.alternateHref ?? screenHref(screen, otherLanguage);
  const width = isConsole ? 'md:px-6' : 'max-w-patient';

  return (
    <div className={cn('flex min-h-dvh flex-col', isProfile && 'patient-nav')}>
      <a
        href="#content"
        className="sr-only rounded-control bg-surface px-4 py-2 focus:not-sr-only focus:absolute focus:start-4 focus:top-4 focus:z-20"
      >
        {copy.skipToContent}
      </a>
      <header className="shell-header on-board bg-board text-board-ink">
        <div className={cn('shell-gutter mx-auto flex min-h-16 items-center justify-between gap-2', width)}>
          <Link
            href={screenHref('home', lang)}
            aria-label={copy.brand}
            className="flex min-h-tap min-w-tap items-center gap-3 rounded-control"
          >
            <BrandMark className="size-9" />
            {screen !== 'home' && <span className="font-display text-section font-semibold tracking-tight">{copy.brand}</span>}
          </Link>
          <div className="flex items-center gap-1">
            <Link
              data-tour="language"
              href={languageHref + (languageHref.includes('?') ? '&' : '?') + 'language=' + otherLanguage}
              prefetch={false}
              lang={otherLanguage}
              className="press-feedback flex min-h-tap items-center gap-2 rounded-control px-3 text-ui font-semibold text-board-ink hover:bg-board-raised active:bg-board-raised"
            >
              <Globe2 size={18} aria-hidden="true" className="text-board-muted" />
              {copy.switchLanguage}
            </Link>
            {screen === 'daily' && !consoleSubpage?.inbox && (
              <Link href={alertsHref(lang)} prefetch={false} aria-label={monitorMarkup[lang].inbox}
                className="press-feedback grid size-tap place-items-center rounded-control text-board-ink hover:bg-board-raised active:bg-board-raised">
                <Bell size={21} aria-hidden="true" />
              </Link>
            )}
            {!isConsole && !isProfile && (
              <Link
                data-tour="profile"
                href={screenHref('profile', lang)}
                aria-label={copy.editProfile}
                className="press-feedback flex min-h-tap min-w-tap items-center justify-center gap-2 rounded-control px-2 text-ui font-semibold text-board-ink hover:bg-board-raised active:bg-board-raised"
              >
                <UserRound size={21} aria-hidden="true" />
                <span className={cn('hidden', screen !== 'daily' && 'compact:inline')}>{copy.editProfile}</span>
              </Link>
            )}
          </div>
        </div>
      </header>
      {isConsole ? (
        <div className="flex flex-1 flex-col md:flex-row">
          <nav aria-label={copy.consoleNavigation} className={cn(
            'on-board shrink-0 bg-board text-board-ink md:w-64 md:border-t md:border-board-line',
            consoleSubpage && 'order-last md:order-none',
          )}>
            <div className="shell-gutter grid grid-cols-2 gap-1 py-2 md:sticky md:top-0 md:grid-cols-1 md:px-3 md:py-5">
              <ConsoleLink href={screenHref('console', lang)} tour="review-queue" current={!consoleSubpage}>
                <ClipboardList size={20} aria-hidden="true" className="shrink-0" />
                {copy.reviewQueue}
              </ConsoleLink>
              <ConsoleLink href={monitorHref(lang)} tour="patient-monitoring" current={!!consoleSubpage?.monitoring} prefetch={false}>
                <Bell size={20} aria-hidden="true" className="shrink-0" />
                {monitorMarkup[lang].board}
              </ConsoleLink>
              <ConsoleLink href={screenHref('home', lang)} current={false}>
                <Stethoscope size={20} aria-hidden="true" className="shrink-0" />
                {copy.patientApp}
              </ConsoleLink>
              {consoleTour && <div className="col-span-2 md:col-span-1"><TourLaunch id="console" lang={lang} replay /></div>}
            </div>
          </nav>
          <main id="content" tabIndex={-1} className="shell-gutter mx-auto w-full min-w-0 max-w-console flex-1 py-6 md:px-10 md:py-10">
            <RouteMotion key={consoleSubpage?.alternateHref} lang={lang}>{children}</RouteMotion>
          </main>
        </div>
      ) : (
        <>
          <main id="content" tabIndex={-1} className="shell-gutter mx-auto w-full max-w-patient flex-1 pb-10 pt-6">
            <RouteMotion key={screen} lang={lang}>{children}</RouteMotion>
          </main>
          {!isProfile && <PatientNavigation lang={lang} screen={screen} inbox={consoleSubpage?.inbox} />}
        </>
      )}
    </div>
  );
}

function ConsoleLink({ href, tour, current, prefetch, children }: {
  href: string; tour?: string; current: boolean; prefetch?: boolean; children: ReactNode;
}) {
  return (
    <Link href={href} data-tour={tour} prefetch={prefetch} aria-current={current ? 'page' : undefined}
      className={cn(
        'press-feedback relative flex min-h-tap items-center gap-3 rounded-control px-3 text-ui hover:bg-board-raised active:bg-board-raised',
        current ? 'bg-board-raised font-semibold text-board-ink' : 'text-board-muted',
      )}>
      {current && <span aria-hidden="true" className="absolute inset-y-3 start-0 w-1 rounded-pill bg-lamp" />}
      {children}
    </Link>
  );
}
