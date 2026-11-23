'use client';

import Link from 'next/link';
import { WifiOff } from 'lucide-react';
import { useShellLanguage } from '../../components/shell/runtime';
import { Button } from '../../components/ui/button';
import { Message } from '../../lib/messages';
import { shellCopy } from '../../lib/shell/copy';
import { screenHref } from '../../lib/shell/routes';

export default function ErrorScreen({ reset }: { reset: () => void }) {
  const lang = useShellLanguage();
  const copy = shellCopy[lang];

  return (
    <main className="shell-gutter mx-auto max-w-patient py-8">
      <div role="alert">
        <WifiOff size={30} className="text-brand" aria-hidden="true" />
        <h1 className="mt-3 text-title font-bold">{copy.errorTitle}</h1>
        <p className="mt-2 text-body text-muted-ink">
          <Message id="shell.retryAfterError" params={{}} lang={lang} />
        </p>
      </div>
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <Button type="button" onClick={reset}>{copy.retry}</Button>
        <Link href={screenHref('home', lang)} className="inline-flex min-h-tap items-center rounded-control px-3 font-semibold text-brand underline">
          {copy.backHome}
        </Link>
      </div>
    </main>
  );
}
