import { notFound } from 'next/navigation';
import Link from 'next/link';
import { caregiverHref } from '../../../lib/caregiver/routes';
import { demoSignInEnabled } from '../../../lib/clock/demo-account';
import { Message } from '../../../lib/messages';
import { PatientProfile } from '../../../components/onboarding/profile';
import { ShellFrame } from '../../../components/shell/frame';
import { SessionStarted } from '../../../components/shell/session-started';
import { SignOutForm } from '../../../components/shell/sign-out-form';
import { HomeTourReplay } from '../../../components/tour/launch';
import { hasScanProfile } from '../../../lib/onboarding/model';
import { loadOnboarding } from '../../../lib/onboarding/server';
import { isShellLanguage, screenHref } from '../../../lib/shell/routes';

export default async function ProfilePage({ params, searchParams }: {
  params: Promise<{ lang: string }>; searchParams?: Promise<{ step?: string | string[] }>;
}) {
  const { lang } = await params;
  if (!isShellLanguage(lang)) notFound();
  const state = await loadOnboarding();
  const step = (await searchParams)?.step;
  const startAtConsent = step === 'consent' && hasScanProfile(state);
  const alternateHref = screenHref('profile', lang === 'en' ? 'ar' : 'en')
    + (startAtConsent ? '?step=consent' : step === 'sign-up' ? '?step=sign-up' : '');
  return (
    <ShellFrame lang={lang} screen="profile" alternateHref={alternateHref}>
      {state.kind === 'ready' && <SessionStarted key={state.accountId} />}
      <PatientProfile lang={lang} state={state} demoEnabled={demoSignInEnabled()} startAtConsent={startAtConsent}
        signUp={step === 'sign-up'} />
      <Link href={caregiverHref(lang)} className="mt-4 inline-flex min-h-tap items-center text-body font-semibold text-brand-deep underline">
        <Message id="caregiver.manage" lang={lang} params={{}} />
      </Link>
      {(state.kind === 'ready' || state.kind === 'sign-in') && <div className="mt-1">
        <HomeTourReplay id={state.kind === 'ready' ? 'patient' : 'welcome'} lang={lang} />
      </div>}
      {(state.kind === 'ready' || state.kind === 'forbidden') && <SignOutForm lang={lang} />}
    </ShellFrame>
  );
}
