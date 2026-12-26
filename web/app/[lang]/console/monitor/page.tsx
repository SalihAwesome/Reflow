import { notFound } from 'next/navigation';
import { MonitorOptIn, MonitorRefresh } from '../../../../components/monitoring/actions';
import { MonitorState, PatientBoard } from '../../../../components/monitoring/panels';
import { ShellFrame } from '../../../../components/shell/frame';
import { requireRole } from '../../../../lib/accounts/server';
import { loadChatPatients } from '../../../../lib/chat/server';
import { monitorMarkup } from '../../../../lib/monitoring/copy';
import { monitorHref } from '../../../../lib/monitoring/routes';
import { loadMonitorBoard } from '../../../../lib/monitoring/server';
import { isShellLanguage } from '../../../../lib/shell/routes';
import { pageMetadata } from '../../../../lib/shell/page-metadata';

export const generateMetadata = pageMetadata('/console/monitor');

export default async function MonitorPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isShellLanguage(lang)) notFound();
  const copy = monitorMarkup[lang];
  const state = await loadMonitorBoard();
  if (state.kind !== 'ready') await requireRole(lang, 'monitor');
  const patients = state.kind === 'ready' ? state.patients : [];
  const chats = patients.length ? await loadChatPatients() : undefined;
  return <ShellFrame lang={lang} screen="console" alternateHref={monitorHref(lang === 'en' ? 'ar' : 'en')}
    consolePage="monitor" consoleViewer={state.kind === 'ready' ? 'pharmacist' : undefined}>
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-title font-bold">{copy.board}</h1>
      {state.kind === 'ready' && <MonitorOptIn lang={lang} />}
    </div>
    {state.kind === 'ready' && <MonitorRefresh />}
    {patients.length ? <PatientBoard patients={patients} lang={lang} chats={chats} />
      : <MonitorState lang={lang} kind={state.kind === 'ready' ? 'empty' : 'unavailable'} href={monitorHref(lang)} console />}
  </ShellFrame>;
}
