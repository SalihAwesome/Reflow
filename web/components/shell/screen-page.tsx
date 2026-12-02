import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  ArrowRight, ClipboardList, FileCheck2, HeartPulse, ListChecks, ScanLine, UserRound, Watch,
} from 'lucide-react';
import preview from '../../generated/seed/fake-shell-preview.json';
import { shellCopy } from '../../lib/shell/copy';
import {
  isShellLanguage, screenHref, type ScreenId, type ShellLanguage,
} from '../../lib/shell/routes';
import { buttonVariants } from '../ui/button';
import { ShellFrame } from './frame';
import { HomeSample } from './home-sample';

const placeholders = {
  profile: { next: 'scan', Icon: UserRound },
  scan: { next: 'health', Icon: ScanLine },
  health: { next: 'draft', Icon: HeartPulse },
  draft: { next: 'home', Icon: ClipboardList },
  plan: { next: 'home', Icon: FileCheck2 },
  daily: { next: 'home', Icon: ListChecks },
  devices: { next: 'home', Icon: Watch },
  console: { next: null, Icon: ClipboardList },
} as const;

function EmptyScreen({ lang, screen }: { lang: ShellLanguage; screen: keyof typeof placeholders }) {
  const [title, message, action] = shellCopy[lang].screens[screen];
  const { next, Icon } = placeholders[screen];
  return (
    <>
      <h1 className="text-title font-semibold">{title}</h1>
      <div className="mt-5 rounded-panel border border-line bg-surface p-4 sm:p-5">
        <p className="flex items-start gap-3 text-body text-muted-ink">
          <Icon size={22} strokeWidth={1.75} aria-hidden="true" className="mt-1 shrink-0" />
          {message}
        </p>
        {next && (
          <Link href={screenHref(next, lang)} className={buttonVariants({ className: 'mt-4 w-full justify-between gap-3 text-body' })}>
            {action}
            <ArrowRight className="directional-icon shrink-0" size={20} aria-hidden="true" />
          </Link>
        )}
      </div>
    </>
  );
}

export function screenPage(screen: ScreenId) {
  return async function ScreenPage({ params }: { params: Promise<{ lang: string }> }) {
    const { lang } = await params;
    if (!isShellLanguage(lang)) notFound();
    return (
      <ShellFrame lang={lang} screen={screen}>
        {screen === 'home'
          ? <HomeSample lang={lang} preview={preview.fake ? preview : null} />
          : <EmptyScreen lang={lang} screen={screen} />}
      </ShellFrame>
    );
  };
}
