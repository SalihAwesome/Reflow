import { notFound } from 'next/navigation';
import { BandRecorder } from '../../../../components/band/recorder';
import { ShellFrame } from '../../../../components/shell/frame';
import { isShellLanguage } from '../../../../lib/shell/routes';

export default async function BandRecordingPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isShellLanguage(lang)) notFound();
  return (
    <ShellFrame lang={lang} screen="console" consoleSubpage={{ alternateHref: lang === 'ar' ? '/en/console/band' : '/ar/console/band' }}>
      <BandRecorder lang={lang} />
    </ShellFrame>
  );
}
