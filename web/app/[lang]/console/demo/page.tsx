import { notFound, redirect } from 'next/navigation';
import { Database, TriangleAlert } from 'lucide-react';
import { demoCopy } from '../../../../components/demo-clock/copy';
import { DemoClockPanel } from '../../../../components/demo-clock/panel';
import { DemoSignIn } from '../../../../components/demo-clock/sign-in';
import { ShellFrame } from '../../../../components/shell/frame';
import { demoDay } from '../../../../lib/clock/handlers';
import { demoSignInEnabled, signInWithDemoAccount } from '../../../../lib/clock/demo-account';
import { clockHandlers, signInToDemo } from '../../../../lib/clock/server';
import { Message } from '../../../../lib/messages';
import { demoClockHref, isShellLanguage, screenHref } from '../../../../lib/shell/routes';

export default async function DemoClockPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isShellLanguage(lang)) notFound();
  const copy = demoCopy[lang];
  const context = await (await clockHandlers()).panel().catch(() => ({ kind: 'unavailable' } as const));
  if (context.kind === 'forbidden') notFound();
  const href = demoClockHref(lang);
  const home = screenHref('home', lang);

  async function signIn(demo: boolean, _error: string | null, form: FormData) {
    'use server';
    let role;
    try {
      role = demo ? await signInWithDemoAccount('pharmacist') : await signInToDemo(form);
    } catch {
      return 'demoClock.unavailable' as const;
    }
    if (!role) return 'demoClock.signInError' as const;
    redirect(role === 'admin' ? href : home);
  }

  return (
    <ShellFrame lang={lang} screen="console" consoleSubpage={{ alternateHref: demoClockHref(lang === 'ar' ? 'en' : 'ar') }}>
      <header className="mb-5 grid gap-1">
        <div className="flex min-h-tap items-center">
          <h1 className="text-title font-semibold">{copy.title}</h1>
        </div>
        {context.kind === 'ready' && <p className="text-ui text-muted-ink">{copy.description}</p>}
      </header>
      <div>
        {context.kind === 'ready' && (
          <DemoClockPanel lang={lang} initialOffsetMs={context.demo.offsetMs} {...demoDay} />
        )}
        {context.kind === 'sign-in' && <DemoSignIn admin lang={lang} signIn={signIn.bind(null, false)}
          demoAction={demoSignInEnabled() ? signIn.bind(null, true) : undefined} />}
        {context.kind === 'empty' && (
          <p className="flex max-w-patient items-start gap-3 rounded-panel border border-line bg-surface p-5 text-ui text-muted-ink">
            <Database size={20} strokeWidth={1.75} aria-hidden="true" className="mt-0.5 shrink-0" />{copy.empty}
          </p>
        )}
        {context.kind === 'unavailable' && (
          <p role="alert" className="flex max-w-patient items-start gap-3 rounded-panel bg-red-surface p-5 text-ui text-red-ink">
            <TriangleAlert size={20} aria-hidden="true" className="mt-0.5 shrink-0" />
            <Message id="demoClock.unavailable" params={{}} lang={lang} />
          </p>
        )}
      </div>
    </ShellFrame>
  );
}
