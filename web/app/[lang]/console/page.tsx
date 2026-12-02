import Link from 'next/link';
import { ChartColumn } from 'lucide-react';
import { notFound } from 'next/navigation';
import { z } from 'zod';
import { ReviewConsole } from '../../../components/console-review/console';
import { ShellFrame } from '../../../components/shell/frame';
import { SessionStarted } from '../../../components/shell/session-started';
import { buttonVariants } from '../../../components/ui/button';
import { demoSignInEnabled } from '../../../lib/clock/demo-account';
import { Message } from '../../../lib/messages';
import { reviewHref } from '../../../lib/console-review/routes';
import { loadConsole } from '../../../lib/console-review/server';
import { shellCopy } from '../../../lib/shell/copy';
import { isShellLanguage, reportsHref } from '../../../lib/shell/routes';

export default async function ConsolePage({ params, searchParams }: {
  params: Promise<{ lang: string }>; searchParams?: Promise<{ case?: string | string[] }>;
}) {
  const { lang } = await params;
  if (!isShellLanguage(lang)) notFound();
  const requested = (await searchParams)?.case;
  const parsed = z.uuid().safeParse(requested);
  const caseId = parsed.success ? parsed.data : undefined;
  const state = await loadConsole(caseId);
  const subpage = caseId ? { alternateHref: reviewHref(lang === 'en' ? 'ar' : 'en', caseId) } : undefined;
  return <ShellFrame lang={lang} screen="console" consoleSubpage={subpage} consoleTour={state.kind === 'ready'}>
    {state.kind === 'ready' && <SessionStarted key={state.staff.id} />}
    <header className="mb-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <h1 className="text-title font-semibold">{shellCopy[lang].screens.console[0]}</h1>
      {state.kind === 'ready' && <Link href={reportsHref(lang)} className={buttonVariants({ variant: 'outline', className: 'gap-2' })}>
        <ChartColumn size={18} aria-hidden="true" className="shrink-0 text-brand" />
        <Message id="ramadan.reports" lang={lang} params={{}} />
      </Link>}
    </header>
    <ReviewConsole lang={lang} state={state} caseRequested={requested !== undefined} demoEnabled={demoSignInEnabled()} />
  </ShellFrame>;
}
