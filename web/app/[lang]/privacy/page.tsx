import { notFound } from 'next/navigation';
import { CircleAlert } from 'lucide-react';
import { ShellFrame } from '../../../components/shell/frame';
import { PageHeader } from '../../../components/shell/page-header';
import { pageMetadata } from '../../../lib/shell/page-metadata';
import { isShellLanguage, publicHref } from '../../../lib/shell/routes';
import { siteCopy } from '../../../lib/shell/site-copy';

export const generateMetadata = pageMetadata('/privacy');

export default async function PrivacyPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isShellLanguage(lang)) notFound();
  const copy = siteCopy[lang].privacy;
  return <ShellFrame lang={lang} screen="profile" alternateHref={publicHref('/privacy', lang === 'en' ? 'ar' : 'en')}>
    <div className="space-y-6">
      <PageHeader lang={lang} title={copy.title} intro={copy.intro} />
      <p className="flex items-start gap-3 rounded-control bg-fake-surface p-4 text-body text-fake-ink">
        <CircleAlert size={22} aria-hidden="true" className="mt-1 shrink-0" />{copy.demo}
      </p>
      {copy.sections.map(([title, items]) => <section key={title}>
        <h2 className="text-section font-bold">{title}</h2>
        <ul className="mt-2 list-disc space-y-2 ps-6 text-body text-muted-ink marker:text-brand">
          {items.map((item) => <li key={item}>{item}</li>)}
        </ul>
      </section>)}
    </div>
  </ShellFrame>;
}
