import { notFound } from 'next/navigation';
import { ShellFrame } from '../../../components/shell/frame';
import { PageHeader } from '../../../components/shell/page-header';
import { pageMetadata } from '../../../lib/shell/page-metadata';
import { isShellLanguage, publicHref } from '../../../lib/shell/routes';
import { siteCopy } from '../../../lib/shell/site-copy';

export const generateMetadata = pageMetadata('/about');

export default async function AboutPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isShellLanguage(lang)) notFound();
  const copy = siteCopy[lang].about;
  return <ShellFrame lang={lang} screen="profile" alternateHref={publicHref('/about', lang === 'en' ? 'ar' : 'en')}>
    <div className="space-y-6">
      <PageHeader lang={lang} title={copy.title} intro={copy.intro} />
      {copy.sections.map(([title, text]) => <section key={title}>
        <h2 className="text-section font-bold">{title}</h2>
        <p className="mt-2 text-body text-muted-ink">{text}</p>
      </section>)}
    </div>
  </ShellFrame>;
}
