import { notFound } from 'next/navigation';
import { BandRecorder } from '../../../../components/band/recorder';
import { ShellFrame } from '../../../../components/shell/frame';
import { readAccount, requireRole } from '../../../../lib/accounts/server';
import { bandRecorderHref, isShellLanguage } from '../../../../lib/shell/routes';
import { pageMetadata } from '../../../../lib/shell/page-metadata';

export const generateMetadata = pageMetadata('/console/band');

export default async function BandRecordingPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isShellLanguage(lang)) notFound();
  await requireRole(lang, 'band');
  const account = await readAccount().catch(() => null);
  return (
    <ShellFrame lang={lang} screen="console" alternateHref={bandRecorderHref(lang === 'ar' ? 'en' : 'ar')}
      consoleViewer={account?.role === 'admin' ? 'admin' : account?.role === 'pharmacist' ? 'pharmacist' : undefined}>
      <BandRecorder lang={lang} />
    </ShellFrame>
  );
}
