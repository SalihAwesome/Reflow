import { notFound } from 'next/navigation';
import { MonitorOptIn, MonitorRefresh } from '../../../components/monitoring/actions';
import { AlertInbox, MonitorState } from '../../../components/monitoring/panels';
import { ShellFrame } from '../../../components/shell/frame';
import { monitorMarkup } from '../../../lib/monitoring/copy';
import { alertsHref } from '../../../lib/monitoring/routes';
import { loadMonitorViewer } from '../../../lib/monitoring/server';
import { isShellLanguage, screenHref } from '../../../lib/shell/routes';

export default async function AlertsPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isShellLanguage(lang)) notFound();
  const state = await loadMonitorViewer();
  return <ShellFrame lang={lang} screen="daily" consoleSubpage={{ alternateHref: alertsHref(lang === 'en' ? 'ar' : 'en'), inbox: true }}>
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
      <h1 id="monitor-inbox-heading" tabIndex={-1} className="text-title font-bold">{monitorMarkup[lang].inbox}</h1>
      {state.kind === 'ready' && <MonitorOptIn lang={lang} />}
    </div>
    {state.kind === 'ready' ? <>
      <MonitorRefresh />
      <AlertInbox lang={lang} viewer={state.viewer} />
    </> : <MonitorState lang={lang} kind={state.kind} href={state.kind === 'sign-in' ? screenHref('plan', lang) : alertsHref(lang)} />}
  </ShellFrame>;
}
