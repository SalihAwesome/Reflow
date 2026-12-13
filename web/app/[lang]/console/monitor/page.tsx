import { notFound } from 'next/navigation';
import { ConsoleForbidden } from '../../../../components/console-review/forbidden';
import { MonitorOptIn, MonitorRefresh } from '../../../../components/monitoring/actions';
import { MonitorState, PatientBoard } from '../../../../components/monitoring/panels';
import { ShellFrame } from '../../../../components/shell/frame';
import { monitorMarkup } from '../../../../lib/monitoring/copy';
import { monitorHref } from '../../../../lib/monitoring/routes';
import { loadMonitorBoard } from '../../../../lib/monitoring/server';
import { isShellLanguage, screenHref } from '../../../../lib/shell/routes';

export default async function MonitorPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isShellLanguage(lang)) notFound();
  const copy = monitorMarkup[lang];
  const state = await loadMonitorBoard();
  const patients = state.kind === 'ready' ? state.patients : [];
  const href = state.kind === 'sign-in' ? screenHref('console', lang) : monitorHref(lang);
  return <ShellFrame lang={lang} screen="console" consoleTour={state.kind === 'ready'} consoleSignOut={state.kind === 'ready'}
    consoleSubpage={{ alternateHref: monitorHref(lang === 'en' ? 'ar' : 'en'), monitoring: true }}>
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-title font-bold">{copy.board}</h1>
      {state.kind === 'ready' && <MonitorOptIn lang={lang} />}
    </div>
    {state.kind === 'ready' && <MonitorRefresh />}
    {state.kind === 'forbidden' ? <ConsoleForbidden lang={lang} />
      : state.kind === 'ready' && patients.length ? <PatientBoard patients={patients} lang={lang} /> : (
      <MonitorState lang={lang} kind={state.kind === 'ready' ? 'empty' : state.kind} href={href} console />
    )}
  </ShellFrame>;
}
