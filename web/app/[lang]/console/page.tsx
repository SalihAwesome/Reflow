import Link from 'next/link';
import { notFound } from 'next/navigation';
import { z } from 'zod';
import { ReviewConsole } from '../../../components/console-review/console';
import { ShellFrame } from '../../../components/shell/frame';
import { SessionStarted } from '../../../components/shell/session-started';
import { requireRole } from '../../../lib/accounts/server';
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
  if (state.kind !== 'ready') await requireRole(lang, 'console');
  const subpage = caseId ? { alternateHref: reviewHref(lang === 'en' ? 'ar' : 'en', caseId) } : undefined;
  return <ShellFrame lang={lang} screen="console" consoleSubpage={subpage}
    consoleTour={state.kind === 'ready'} consoleSignOut={state.kind === 'ready'}>
    {state.kind === 'ready' && <SessionStarted key={state.staff.id} />}
    <header className="mb-4 flex flex-wrap items-center justify-between gap-x-4">
      <h1 className="text-title font-bold">{shellCopy[lang].screens.console}</h1>
      {state.kind === 'ready' && <Link href={reportsHref(lang)}
        className="inline-flex min-h-tap items-center text-ui font-semibold text-brand underline underline-offset-4">
        <Message id="ramadan.reports" lang={lang} params={{}} />
      </Link>}
    </header>
    <ReviewConsole lang={lang} state={state} caseRequested={requested !== undefined} />
  </ShellFrame>;
}
