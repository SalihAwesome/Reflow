import type { ReactNode } from 'react';
import Link from 'next/link';
import { Bell, ClipboardList, Globe2, LifeBuoy, Stethoscope, UserRound, Waves } from 'lucide-react';
import { monitorMarkup } from '../../lib/monitoring/copy';
import { alertsHref, monitorHref } from '../../lib/monitoring/routes';
import { shellCopy } from '../../lib/shell/copy';
import { breakFastHref, screenHref, type ScreenId, type ShellLanguage } from '../../lib/shell/routes';
import { cn } from '../../lib/utils';
import { TourLaunch } from '../tour/launch';
import { RouteMotion } from '../ui/motion';
import { PatientNavigation } from './patient-navigation';

type FrameProps = {
  lang: ShellLanguage;
  screen: ScreenId;
  consoleSubpage?: { alternateHref: string; monitoring?: boolean; inbox?: boolean };
  consoleTour?: boolean;
  alternateHref?: string;
  helpPage?: boolean;
  children: ReactNode;
};

export function ShellFrame({ lang, screen, consoleSubpage, consoleTour, alternateHref, helpPage, children }: FrameProps) {
  const copy = shellCopy[lang];
  const otherLanguage = lang === 'en' ? 'ar' : 'en';
  const isConsole = screen === 'console';
  const isProfile = screen === 'profile';
  const languageHref = alternateHref ?? consoleSubpage?.alternateHref ?? screenHref(screen, otherLanguage);
  const width = isConsole ? 'max-w-console' : 'max-w-patient';

  return (
    <div className={cn('flex min-h-dvh flex-col', isProfile && 'patient-nav')}>
      <a
        href="#content"
        className="sr-only rounded-control bg-surface px-4 py-2 focus:not-sr-only focus:absolute focus:start-4 focus:top-4 focus:z-20"
      >
        {copy.skipToContent}
      </a>
      <header className="shell-header border-b border-line bg-surface">
        <div className={cn('shell-gutter mx-auto flex min-h-18 items-center justify-between gap-2', width)}>
          <Link
            href={screenHref('home', lang)}
            aria-label={copy.brand}
            className="flex min-h-tap min-w-tap items-center gap-2 rounded-control font-bold"
          >
            <span className="grid size-9 place-items-center rounded-control bg-brand-deep text-paper">
              <Waves size={22} aria-hidden="true" />
            </span>
            <span className={cn('text-section', !isConsole && 'hidden sm:inline')}>{copy.brand}</span>
          </Link>
          <div className="flex items-center gap-1">
            {!isConsole && !helpPage && (
              <Link href={breakFastHref(lang)} prefetch={false} aria-label={copy.fastingHelp}
                className="flex min-h-tap min-w-tap items-center justify-center gap-2 rounded-control px-2 text-ui font-semibold text-brand-deep hover:bg-brand-soft active:bg-brand-soft">
                <LifeBuoy size={21} aria-hidden="true" className="shrink-0" />
                <span className={cn('hidden', screen === 'daily' ? 'sm:inline' : 'compact:inline')}>{copy.fastingHelp}</span>
              </Link>
            )}
            <Link
              data-tour="language"
              href={languageHref + (languageHref.includes('?') ? '&' : '?') + 'language=' + otherLanguage}
              prefetch={false}
              lang={otherLanguage}
              className="flex min-h-tap items-center gap-2 rounded-control px-2 text-ui font-semibold text-brand-deep hover:bg-brand-soft active:bg-brand-soft"
            >
              <Globe2 size={18} aria-hidden="true" />
              {copy.switchLanguage}
            </Link>
            {screen === 'daily' && !consoleSubpage?.inbox && (
              <Link href={alertsHref(lang)} prefetch={false} aria-label={monitorMarkup[lang].inbox}
                className="grid size-tap place-items-center rounded-control text-brand-deep hover:bg-brand-soft">
                <Bell size={21} aria-hidden="true" />
              </Link>
            )}
            {!isConsole && !isProfile && (
              <Link
                data-tour="profile"
                href={screenHref('profile', lang)}
                aria-label={copy.editProfile}
                className="grid size-tap place-items-center rounded-control text-brand-deep hover:bg-brand-soft active:bg-brand-soft"
              >
                <UserRound size={21} aria-hidden="true" />
              </Link>
            )}
          </div>
        </div>
      </header>
      {isConsole ? (
        <div className="shell-gutter mx-auto grid w-full max-w-console flex-1 content-start gap-6 py-6 md:grid-cols-4 md:py-10">
          <nav aria-label={copy.consoleNavigation} className={cn(
            'rounded-panel border border-line bg-surface p-3 md:self-start',
            consoleSubpage && 'order-last grid grid-cols-2 gap-1 md:order-none md:grid-cols-1',
          )}>
            <Link
              data-tour="review-queue"
              href={screenHref('console', lang)}
              aria-current={consoleSubpage ? undefined : 'page'}
              className={cn(
                'flex min-h-tap items-center gap-3 rounded-control px-3 text-ui hover:bg-brand-soft active:bg-brand-soft',
                consoleSubpage ? 'text-muted-ink' : 'bg-brand-soft font-semibold text-brand-deep',
              )}
            >
              <ClipboardList size={20} aria-hidden="true" className="shrink-0" />
              {copy.reviewQueue}
            </Link>
            <Link href={monitorHref(lang)} data-tour="patient-monitoring" prefetch={false} aria-current={consoleSubpage?.monitoring ? 'page' : undefined}
              className={cn('flex min-h-tap items-center gap-3 rounded-control px-3 text-ui hover:bg-brand-soft active:bg-brand-soft',
                consoleSubpage?.monitoring ? 'bg-brand-soft font-semibold text-brand-deep' : 'text-muted-ink')}>
              <Bell size={20} aria-hidden="true" className="shrink-0" />
              {monitorMarkup[lang].board}
            </Link>
            <Link
              href={screenHref('home', lang)}
              className={cn(
                'flex min-h-tap items-center gap-3 rounded-control px-3 text-ui text-muted-ink hover:bg-brand-soft active:bg-brand-soft',
                !consoleSubpage && 'mt-1',
              )}
            >
              <Stethoscope size={20} aria-hidden="true" className="shrink-0" />
              {copy.patientApp}
            </Link>
            {consoleTour && <TourLaunch id="console" lang={lang} replay />}
          </nav>
          <main id="content" tabIndex={-1} className="min-w-0 md:col-span-3">
            <RouteMotion key={consoleSubpage?.alternateHref} lang={lang}>{children}</RouteMotion>
          </main>
        </div>
      ) : (
        <>
          <main id="content" tabIndex={-1} className="shell-gutter mx-auto w-full max-w-patient flex-1 py-6">
            <RouteMotion key={screen} lang={lang}>{children}</RouteMotion>
          </main>
          {!isProfile && <PatientNavigation lang={lang} screen={screen} inbox={consoleSubpage?.inbox} />}
        </>
      )}
    </div>
  );
}
