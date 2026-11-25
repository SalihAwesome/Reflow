import { notFound } from 'next/navigation';
import { z } from 'zod';
import { ReviewConsole } from '../../../components/console-review/console';
import { ShellFrame } from '../../../components/shell/frame';
import { reviewHref } from '../../../lib/console-review/routes';
import { loadConsole } from '../../../lib/console-review/server';
import { shellCopy } from '../../../lib/shell/copy';
import { isShellLanguage } from '../../../lib/shell/routes';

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
  return <ShellFrame lang={lang} screen="console" consoleSubpage={subpage}>
    <h1 className="mb-4 text-title font-bold">{shellCopy[lang].screens.console[0]}</h1>
    <ReviewConsole lang={lang} state={state} caseRequested={requested !== undefined} />
  </ShellFrame>;
}
