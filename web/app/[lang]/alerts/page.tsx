import { notFound } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { caregiverHref } from '../../../lib/caregiver/routes';
import { Message } from '../../../lib/messages';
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
  const caregiver = state.kind === 'ready' && state.viewer.role === 'caregiver';
  return <ShellFrame lang={lang} screen={caregiver ? 'profile' : 'daily'} consoleSubpage={{ alternateHref: alertsHref(lang === 'en' ? 'ar' : 'en'), inbox: true }}>
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
      <h1 id="monitor-inbox-heading" tabIndex={-1} className="text-title font-semibold">{monitorMarkup[lang].inbox}</h1>
      {state.kind === 'ready' && <MonitorOptIn lang={lang} />}
    </div>
    {caregiver && <Link href={caregiverHref(lang)} className="mb-4 inline-flex min-h-tap items-center gap-2 text-body font-semibold text-brand underline">
      <ArrowLeft size={20} aria-hidden="true" className="directional-icon shrink-0" />
      <Message id="caregiver.patients" lang={lang} params={{}} />
    </Link>}
    {state.kind === 'ready' ? <>
      <MonitorRefresh />
      <AlertInbox lang={lang} viewer={state.viewer} />
    </> : <MonitorState lang={lang} kind={state.kind} href={state.kind === 'sign-in' ? screenHref('plan', lang) : alertsHref(lang)} />}
  </ShellFrame>;
}
