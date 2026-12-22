import { notFound } from 'next/navigation';
import { z } from 'zod';
import { ReviewConsole } from '../../../components/console-review/console';
import { ShellFrame } from '../../../components/shell/frame';
import { SessionStarted } from '../../../components/shell/session-started';
import { requireRole } from '../../../lib/accounts/server';
import { reviewHref } from '../../../lib/console-review/routes';
import { loadConsole } from '../../../lib/console-review/server';
import { shellCopy } from '../../../lib/shell/copy';
import { isShellLanguage } from '../../../lib/shell/routes';
import { pageMetadata } from '../../../lib/shell/page-metadata';

export const generateMetadata = pageMetadata('/console');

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
  return <ShellFrame lang={lang} screen="console" alternateHref={caseId && reviewHref(lang === 'en' ? 'ar' : 'en', caseId)}
    consolePage="console" consoleViewer={state.kind === 'ready' ? 'pharmacist' : undefined}>
    {state.kind === 'ready' && <SessionStarted key={state.staff.id} />}
    <h1 className="mb-4 text-title font-bold">{shellCopy[lang].screens.console}</h1>
    <ReviewConsole lang={lang} state={state} caseRequested={requested !== undefined} />
  </ShellFrame>;
}
