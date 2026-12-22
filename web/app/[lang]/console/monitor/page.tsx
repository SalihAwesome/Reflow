import { notFound } from 'next/navigation';
import { MonitorOptIn, MonitorRefresh } from '../../../../components/monitoring/actions';
import { MonitorState, PatientBoard } from '../../../../components/monitoring/panels';
import { ShellFrame } from '../../../../components/shell/frame';
import { requireRole } from '../../../../lib/accounts/server';
import { monitorMarkup } from '../../../../lib/monitoring/copy';
import { monitorHref } from '../../../../lib/monitoring/routes';
import { loadMonitorBoard } from '../../../../lib/monitoring/server';
import { isShellLanguage } from '../../../../lib/shell/routes';

export default async function MonitorPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isShellLanguage(lang)) notFound();
  const copy = monitorMarkup[lang];
  const state = await loadMonitorBoard();
  if (state.kind !== 'ready') await requireRole(lang, 'monitor');
  const patients = state.kind === 'ready' ? state.patients : [];
  return <ShellFrame lang={lang} screen="console" consoleTour={state.kind === 'ready'} consoleSignOut={state.kind === 'ready'}
    consoleSubpage={{ alternateHref: monitorHref(lang === 'en' ? 'ar' : 'en'), monitoring: true }}>
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-title font-bold">{copy.board}</h1>
      {state.kind === 'ready' && <MonitorOptIn lang={lang} />}
    </div>
    {state.kind === 'ready' && <MonitorRefresh />}
    {patients.length ? <PatientBoard patients={patients} lang={lang} />
      : <MonitorState lang={lang} kind={state.kind === 'ready' ? 'empty' : 'unavailable'} href={monitorHref(lang)} console />}
  </ShellFrame>;
}
