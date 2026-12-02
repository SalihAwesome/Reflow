'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { RotateCcw, WifiOff } from 'lucide-react';
import { ShellFrame } from '../../components/shell/frame';
import { useShellLanguage } from '../../components/shell/runtime';
import { Button, buttonVariants } from '../../components/ui/button';
import { Message } from '../../lib/messages';
import { shellCopy } from '../../lib/shell/copy';
import { screenHref, screenPaths, type ScreenId } from '../../lib/shell/routes';

// Keep the frame of the screen that failed, so the patient keeps the same header and tabs.
function failedScreen(pathname: string): ScreenId {
  const segment = pathname.replace(/^\/(?:ar|en)(?=\/|$)/, '').split('/')[1] ?? '';
  if (segment === 'caregiver') return 'profile';
  const screens = Object.keys(screenPaths) as ScreenId[];
  return screens.find((screen) => screenPaths[screen] === '/' + segment) ?? 'home';
}

export default function ErrorScreen({ reset }: { reset: () => void }) {
  const lang = useShellLanguage();
  const copy = shellCopy[lang];
  const screen = failedScreen(usePathname());

  return (
    <ShellFrame lang={lang} screen={screen}>
      <div role="alert">
        <h1 className="text-title font-semibold">{copy.errorTitle}</h1>
        <p className="mt-3 flex items-start gap-3 rounded-panel border border-line bg-surface px-4 py-3 text-body text-muted-ink">
          <WifiOff size={22} strokeWidth={1.75} className="mt-1 shrink-0" aria-hidden="true" />
          <Message id="shell.retryAfterError" params={{}} lang={lang} />
        </p>
      </div>
      <div className="mt-5 grid gap-2">
        <Button type="button" className="w-full gap-2 text-body" onClick={reset}>
          <RotateCcw size={20} aria-hidden="true" />{copy.retry}
        </Button>
        <Link href={screenHref('home', lang)} className={buttonVariants({ variant: 'outline', className: 'w-full text-body' })}>
          {copy.backHome}
        </Link>
      </div>
    </ShellFrame>
  );
}
