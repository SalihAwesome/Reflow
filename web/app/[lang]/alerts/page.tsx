import { notFound } from 'next/navigation';
import Link from 'next/link';
import { requireRole } from '../../../lib/accounts/server';
import { caregiverHref } from '../../../lib/caregiver/routes';
import { Message } from '../../../lib/messages';
import { MonitorOptIn, MonitorRefresh } from '../../../components/monitoring/actions';
import { AlertInbox, MonitorState } from '../../../components/monitoring/panels';
import { PharmacyContact } from '../../../components/patient-plan/pharmacy-contact';
import { ShellFrame } from '../../../components/shell/frame';
import { monitorMarkup } from '../../../lib/monitoring/copy';
import { alertsHref } from '../../../lib/monitoring/routes';
import { loadMonitorViewer } from '../../../lib/monitoring/server';
import { loadPharmacy } from '../../../lib/patient-plan/pharmacy';
import { isShellLanguage } from '../../../lib/shell/routes';
import { pageMetadata } from '../../../lib/shell/page-metadata';

export const generateMetadata = pageMetadata('/alerts');

export default async function AlertsPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isShellLanguage(lang)) notFound();
  const state = await loadMonitorViewer();
  if (state.kind !== 'ready' || state.viewer.role === 'pharmacist') await requireRole(lang, 'alerts');
  const caregiver = state.kind === 'ready' && state.viewer.role === 'caregiver';
  const pharmacy = state.kind === 'ready' && state.viewer.role === 'patient' ? await loadPharmacy() : null;
  return <ShellFrame lang={lang} screen={caregiver ? 'profile' : 'daily'} alternateHref={alertsHref(lang === 'en' ? 'ar' : 'en')} inbox>
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
      <h1 id="monitor-inbox-heading" tabIndex={-1} className="text-title font-bold">{monitorMarkup[lang].inbox}</h1>
      {state.kind === 'ready' && <MonitorOptIn lang={lang} />}
    </div>
    {caregiver && <Link href={caregiverHref(lang)} className="mb-4 inline-flex min-h-tap items-center text-body font-semibold text-brand-deep underline">
      <Message id="caregiver.patients" lang={lang} params={{}} />
    </Link>}
    {state.kind === 'ready' ? <>
      <MonitorRefresh />
      <AlertInbox lang={lang} viewer={state.viewer} />
      {pharmacy && <div className="mt-5"><PharmacyContact pharmacy={pharmacy} lang={lang} /></div>}
    </> : <MonitorState lang={lang} kind="unavailable" href={alertsHref(lang)} />}
  </ShellFrame>;
}
