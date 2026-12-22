import { notFound } from 'next/navigation';
import { demoCopy } from '../../../../components/demo-clock/copy';
import { DemoClockPanel } from '../../../../components/demo-clock/panel';
import { ShellFrame } from '../../../../components/shell/frame';
import { demoDay } from '../../../../lib/clock/handlers';
import { requireRole } from '../../../../lib/accounts/server';
import { clockHandlers } from '../../../../lib/clock/server';
import { Message } from '../../../../lib/messages';
import { demoClockHref, isShellLanguage } from '../../../../lib/shell/routes';
import { pageMetadata } from '../../../../lib/shell/page-metadata';

export const generateMetadata = pageMetadata('/console/demo');

export default async function DemoClockPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isShellLanguage(lang)) notFound();
  const copy = demoCopy[lang];
  const context = await (await clockHandlers()).panel().catch(() => ({ kind: 'unavailable' } as const));
  if (context.kind === 'sign-in' || context.kind === 'forbidden') await requireRole(lang, 'demo');

  return (
    <ShellFrame lang={lang} screen="console" alternateHref={demoClockHref(lang === 'ar' ? 'en' : 'ar')}
      consolePage="demo" consoleViewer="admin">
      <h1 className="text-title font-bold">{copy.title}</h1>
      {context.kind === 'ready' && <p className="mt-1 text-ui text-muted-ink">{copy.description}</p>}
      <div className="mt-5">
        {context.kind === 'ready' && (
          <DemoClockPanel lang={lang} initialOffsetMs={context.demo.offsetMs} {...demoDay} />
        )}
        {context.kind === 'empty' && (
          <p className="rounded-panel border border-line bg-surface p-5 text-ui">{copy.empty}</p>
        )}
        {context.kind !== 'ready' && context.kind !== 'empty' && (
          <p role="alert" className="rounded-panel bg-red-surface p-5 text-ui text-red-ink">
            <Message id="demoClock.unavailable" params={{}} lang={lang} />
          </p>
        )}
      </div>
    </ShellFrame>
  );
}
