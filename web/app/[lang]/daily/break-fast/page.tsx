import { notFound } from 'next/navigation';
import { BreakFastGuide, ReligiousGuidance } from '../../../../components/daily-use/guide';
import { ShellFrame } from '../../../../components/shell/frame';
import { breakFastHref, isShellLanguage } from '../../../../lib/shell/routes';

export default async function BreakFastPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isShellLanguage(lang)) notFound();
  return <ShellFrame lang={lang} screen="daily" helpPage alternateHref={breakFastHref(lang === 'en' ? 'ar' : 'en')}>
    <div className="space-y-6">
      <BreakFastGuide lang={lang} />
      <ReligiousGuidance lang={lang} open />
    </div>
  </ShellFrame>;
}
