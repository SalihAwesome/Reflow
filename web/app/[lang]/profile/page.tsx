import { notFound } from 'next/navigation';
import Link from 'next/link';
import { ArrowRight, UsersRound } from 'lucide-react';
import { caregiverHref } from '../../../lib/caregiver/routes';
import { demoSignInEnabled } from '../../../lib/clock/demo-account';
import { Message } from '../../../lib/messages';
import { PatientProfile } from '../../../components/onboarding/profile';
import { ShellFrame } from '../../../components/shell/frame';
import { SessionStarted } from '../../../components/shell/session-started';
import { HomeTourReplay } from '../../../components/tour/launch';
import { hasScanProfile } from '../../../lib/onboarding/model';
import { loadOnboarding } from '../../../lib/onboarding/server';
import { isShellLanguage } from '../../../lib/shell/routes';

export default async function ProfilePage({ params, searchParams }: {
  params: Promise<{ lang: string }>; searchParams?: Promise<{ step?: string | string[] }>;
}) {
  const { lang } = await params;
  if (!isShellLanguage(lang)) notFound();
  const state = await loadOnboarding();
  const startAtConsent = (await searchParams)?.step === 'consent' && hasScanProfile(state);
  return (
    <ShellFrame lang={lang} screen="profile">
      {state.kind === 'ready' && <SessionStarted key={state.accountId} />}
      <PatientProfile lang={lang} state={state} demoEnabled={demoSignInEnabled()} startAtConsent={startAtConsent} />
      <div className="mt-10 divide-y divide-line overflow-hidden rounded-panel border border-line bg-surface">
        <Link href={caregiverHref(lang)}
          className="press-feedback flex min-h-tap items-center gap-3 px-4 py-3 text-body font-semibold text-ink hover:bg-brand-soft active:bg-brand-soft">
          <UsersRound size={20} strokeWidth={1.75} aria-hidden="true" className="shrink-0 text-muted-ink" />
          <span className="grow"><Message id="caregiver.manage" lang={lang} params={{}} /></span>
          <ArrowRight size={20} aria-hidden="true" className="directional-icon shrink-0 text-brand" />
        </Link>
        {(state.kind === 'ready' || state.kind === 'sign-in') &&
          <HomeTourReplay id={state.kind === 'ready' ? 'patient' : 'welcome'} lang={lang} />}
      </div>
    </ShellFrame>
  );
}
