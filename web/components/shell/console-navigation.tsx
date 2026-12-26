import Link from 'next/link';
import { Bell, ChartColumn, ClipboardList, Clock, MessageSquare, Settings, UserCheck } from 'lucide-react';
import { destinationHref } from '../../lib/accounts/roles';
import { shellCopy } from '../../lib/shell/copy';
import type { ShellLanguage } from '../../lib/shell/routes';
import { cn } from '../../lib/utils';
import { ChatCount } from '../chat/count';
import { TourLaunch } from '../tour/launch';
import { SignOutForm } from './sign-out-form';

const pages = {
  console: { Icon: ClipboardList, tour: 'review-queue' },
  monitor: { Icon: Bell, tour: 'patient-monitoring' },
  reports: { Icon: ChartColumn, tour: undefined },
  messages: { Icon: MessageSquare, tour: undefined },
  access: { Icon: UserCheck, tour: undefined },
  demo: { Icon: Clock, tour: undefined },
  account: { Icon: Settings, tour: undefined },
} as const;

export type ConsolePage = keyof typeof pages;
export type ConsoleViewer = 'pharmacist' | 'admin';

const menus: Record<ConsoleViewer, readonly ConsolePage[]> = {
  pharmacist: ['console', 'monitor', 'messages', 'reports', 'account'],
  admin: ['access', 'demo', 'account'],
};

// Without a viewer nobody is signed in, or the account could not load. The pages stay reachable and the account actions go.
export function ConsoleNavigation({ lang, viewer, current }: { lang: ShellLanguage; viewer?: ConsoleViewer; current?: ConsolePage }) {
  const copy = shellCopy[lang];
  return <nav aria-label={copy.consoleNavigation} className={cn(
    'console-nav flex gap-1 overflow-x-auto rounded-panel border border-line bg-surface p-2 print:hidden *:shrink-0',
    'md:sticky md:top-6 md:grid md:overflow-visible md:self-start md:p-3',
  )}>
    {menus[viewer ?? 'pharmacist'].map((page) => {
      const { Icon, tour } = pages[page];
      const active = page === current;
      return <Link key={page} href={destinationHref(page, lang)} prefetch={false} data-tour={tour} aria-current={active ? 'page' : undefined}
        className={cn('flex min-h-tap items-center gap-3 rounded-control px-3 text-ui', active
          ? 'bg-brand-deep font-semibold text-paper hover:bg-brand active:bg-brand' : 'text-muted-ink hover:bg-brand-soft active:bg-brand-soft')}>
        <Icon size={20} aria-hidden="true" className="hidden shrink-0 md:block" />
        {copy.consolePages[page]}
        {page === 'messages' && viewer === 'pharmacist' && <ChatCount lang={lang} />}
      </Link>;
    })}
    {viewer === 'pharmacist' && <TourLaunch id="console" lang={lang} replay />}
    {viewer && <SignOutForm lang={lang} sidebar />}
  </nav>;
}
