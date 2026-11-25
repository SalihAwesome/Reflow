import { notFound } from 'next/navigation';
import Link from 'next/link';
import { caregiverHref } from '../../../lib/caregiver/routes';
import { Message } from '../../../lib/messages';
import { PatientProfile } from '../../../components/onboarding/profile';
import { ShellFrame } from '../../../components/shell/frame';
import { loadOnboarding } from '../../../lib/onboarding/server';
import { isShellLanguage } from '../../../lib/shell/routes';

export default async function ProfilePage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isShellLanguage(lang)) notFound();
  return (
    <ShellFrame lang={lang} screen="profile">
      <PatientProfile lang={lang} state={await loadOnboarding()} />
      <Link href={caregiverHref(lang)} className="mt-4 inline-flex min-h-tap items-center text-body font-semibold text-brand-deep underline">
        <Message id="caregiver.manage" lang={lang} params={{}} />
      </Link>
    </ShellFrame>
  );
}
