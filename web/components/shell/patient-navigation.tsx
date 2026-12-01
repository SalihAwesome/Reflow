'use client';

import Link from 'next/link';
import { ClipboardList, House, ListChecks, Watch } from 'lucide-react';
import { motion } from 'motion/react';
import { shellCopy } from '../../lib/shell/copy';
import { screenHref, type ScreenId, type ShellLanguage } from '../../lib/shell/routes';
import { cn } from '../../lib/utils';
import { easeOut, useReducedMotion } from '../ui/motion';

const tabs = [
  { screen: 'home', Icon: House },
  { screen: 'plan', Icon: ClipboardList },
  { screen: 'daily', Icon: ListChecks },
  { screen: 'devices', Icon: Watch },
] as const;

const tabTransition = { duration: 0.26, ease: easeOut };

export function PatientNavigation({ lang, screen, inbox }: { lang: ShellLanguage; screen: ScreenId; inbox?: boolean }) {
  const copy = shellCopy[lang];
  const reduced = useReducedMotion();
  return <nav aria-label={copy.patientNavigation} className="patient-nav sticky bottom-0 z-10 border-t border-line bg-surface">
    <ul className="shell-gutter mx-auto grid max-w-patient grid-cols-4 gap-1 py-2">
      {tabs.map(({ screen: item, Icon }) => {
        const active = screen === item && !inbox;
        return <li key={item} className="min-w-0">
          <Link href={screenHref(item, lang)} data-tour={item === 'home' ? undefined : item + '-tab'}
            aria-current={active ? 'page' : undefined}
            className={cn('press-feedback relative flex min-h-14 flex-col items-center justify-center gap-1 rounded-control text-caption font-semibold hover:bg-brand-soft active:bg-brand-soft',
              active ? 'text-brand-deep' : 'text-muted-ink')}>
            {active && <motion.span aria-hidden="true" layoutId={reduced ? undefined : 'patient-active-tab'}
              transition={{ layout: tabTransition }}
              className="patient-tab-indicator pointer-events-none absolute inset-0 rounded-control bg-brand-soft">
              <span className="absolute inset-x-5 -top-2 h-1 rounded-pill bg-brass" />
            </motion.span>}
            <Icon size={21} aria-hidden="true" className="relative" />
            <span className="relative">{copy[item]}</span>
          </Link>
        </li>;
      })}
    </ul>
  </nav>;
}
