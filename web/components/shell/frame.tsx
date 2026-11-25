import type { ReactNode } from 'react';
import Link from 'next/link';
import {
  Bell, ClipboardList, Globe2, House, ListChecks, Stethoscope, UserRound, Watch, Waves,
} from 'lucide-react';
import { monitorMarkup } from '../../lib/monitoring/copy';
import { alertsHref, monitorHref } from '../../lib/monitoring/routes';
import { shellCopy } from '../../lib/shell/copy';
import { screenHref, type ScreenId, type ShellLanguage } from '../../lib/shell/routes';
import { cn } from '../../lib/utils';

const patientNav = [
  { screen: 'home', Icon: House },
  { screen: 'plan', Icon: ClipboardList },
  { screen: 'daily', Icon: ListChecks },
  { screen: 'devices', Icon: Watch },
] as const;

type FrameProps = {
  lang: ShellLanguage;
  screen: ScreenId;
  consoleSubpage?: { alternateHref: string; monitoring?: boolean; inbox?: boolean };
  alternateHref?: string;
  children: ReactNode;
};

export function ShellFrame({ lang, screen, consoleSubpage, alternateHref, children }: FrameProps) {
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
            className={cn(
              'flex min-h-tap items-center gap-2 rounded-control font-bold',
              screen === 'home' && 'min-w-tap justify-center',
            )}
          >
            <span className="grid size-9 place-items-center rounded-control bg-brand-deep text-paper">
              <Waves size={22} aria-hidden="true" />
            </span>
            {screen !== 'home' && <span className="text-section">{copy.brand}</span>}
          </Link>
          <div className="flex items-center gap-1">
            <Link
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
                href={screenHref('profile', lang)}
                aria-label={copy.editProfile}
                className="flex min-h-tap min-w-tap items-center justify-center gap-2 rounded-control px-2 text-ui font-semibold text-brand-deep hover:bg-brand-soft active:bg-brand-soft"
              >
                <UserRound size={21} aria-hidden="true" />
                <span className="hidden compact:inline">{copy.editProfile}</span>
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
            <Link href={monitorHref(lang)} prefetch={false} aria-current={consoleSubpage?.monitoring ? 'page' : undefined}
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
          </nav>
          <main id="content" tabIndex={-1} className="min-w-0 md:col-span-3">
            {children}
          </main>
        </div>
      ) : (
        <>
          <main id="content" tabIndex={-1} className="shell-gutter mx-auto w-full max-w-patient flex-1 py-6">
            {children}
          </main>
          {!isProfile && <nav aria-label={copy.patientNavigation} className="patient-nav sticky bottom-0 z-10 border-t border-line bg-surface">
            <ul className="shell-gutter mx-auto grid max-w-patient grid-cols-4 gap-1 py-2">
              {patientNav.map(({ screen: item, Icon }) => (
                <li key={item} className="min-w-0">
                  <Link
                    href={screenHref(item, lang)}
                    aria-current={screen === item && !consoleSubpage?.inbox ? 'page' : undefined}
                    className={cn(
                      'flex min-h-14 flex-col items-center justify-center gap-1 rounded-control text-caption font-semibold hover:bg-brand-soft active:bg-brand-soft',
                      screen === item && !consoleSubpage?.inbox ? 'bg-brand-soft text-brand-deep' : 'text-muted-ink',
                    )}
                  >
                    <Icon size={21} aria-hidden="true" />
                    {copy[item]}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>}
        </>
      )}
    </div>
  );
}
