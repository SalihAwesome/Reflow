import { notFound } from 'next/navigation';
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
    </ShellFrame>
  );
}
