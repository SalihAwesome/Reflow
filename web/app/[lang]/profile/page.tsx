import { notFound } from 'next/navigation';
import Link from 'next/link';
import { caregiverHref } from '../../../lib/caregiver/routes';
import { demoSignInEnabled } from '../../../lib/clock/demo-account';
import { Message } from '../../../lib/messages';
import { PatientProfile } from '../../../components/onboarding/profile';
import { ShellFrame } from '../../../components/shell/frame';
import { SessionStarted } from '../../../components/shell/session-started';
import { loadOnboarding } from '../../../lib/onboarding/server';
import { isShellLanguage } from '../../../lib/shell/routes';

export default async function ProfilePage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isShellLanguage(lang)) notFound();
  const state = await loadOnboarding();
  return (
    <ShellFrame lang={lang} screen="profile">
      {state.kind === 'ready' && <SessionStarted key={state.accountId} />}
      <PatientProfile lang={lang} state={state} demoEnabled={demoSignInEnabled()} />
      <Link href={caregiverHref(lang)} className="mt-4 inline-flex min-h-tap items-center text-body font-semibold text-brand-deep underline">
        <Message id="caregiver.manage" lang={lang} params={{}} />
      </Link>
    </ShellFrame>
  );
}
