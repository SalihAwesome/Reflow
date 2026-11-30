import { notFound, redirect } from 'next/navigation';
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
      <h1 className="text-title font-bold">{copy.title}</h1>
      {context.kind === 'ready' && <p className="mt-1 text-ui text-muted-ink">{copy.description}</p>}
      <div className="mt-5">
        {context.kind === 'ready' && (
          <DemoClockPanel lang={lang} initialOffsetMs={context.demo.offsetMs} {...demoDay} />
        )}
        {context.kind === 'sign-in' && <DemoSignIn admin lang={lang} signIn={signIn.bind(null, false)}
          demoAction={demoSignInEnabled() ? signIn.bind(null, true) : undefined} />}
        {context.kind === 'empty' && (
          <p className="rounded-panel border border-line bg-surface p-5 text-ui">{copy.empty}</p>
        )}
        {context.kind === 'unavailable' && (
          <p role="alert" className="rounded-panel bg-red-surface p-5 text-ui text-red-ink">
            <Message id="demoClock.unavailable" params={{}} lang={lang} />
          </p>
        )}
      </div>
    </ShellFrame>
  );
}
