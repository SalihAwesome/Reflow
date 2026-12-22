import { notFound } from 'next/navigation';
import { ChevronDown } from 'lucide-react';
import { FastingHelpRow } from '../../../components/daily-use/guide';
import { ShellFrame } from '../../../components/shell/frame';
import { PageHeader } from '../../../components/shell/page-header';
import { pageMetadata } from '../../../lib/shell/page-metadata';
import { isShellLanguage, publicHref } from '../../../lib/shell/routes';
import { siteCopy } from '../../../lib/shell/site-copy';

export const generateMetadata = pageMetadata('/help');

export default async function HelpPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isShellLanguage(lang)) notFound();
  const copy = siteCopy[lang].help;
  return <ShellFrame lang={lang} screen="profile" alternateHref={publicHref('/help', lang === 'en' ? 'ar' : 'en')}>
    <div className="space-y-6">
      <PageHeader lang={lang} title={copy.title} intro={copy.intro} />
      <FastingHelpRow lang={lang} />
      {copy.groups.map(([group, entries], index) => <section key={group} aria-labelledby={'help-' + index}>
        <h2 id={'help-' + index} className="text-section font-bold">{group}</h2>
        <div className="mt-3 divide-y divide-line rounded-panel border border-line bg-surface">
          {entries.map(([question, answer]) => <details key={question} className="group">
            <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 rounded-panel px-4 py-2 text-body font-semibold text-brand-deep">
              <span className="flex-1">{question}</span>
              <ChevronDown size={20} aria-hidden="true" className="shrink-0 group-open:rotate-180" />
            </summary>
            <p className="px-4 pb-4 text-body text-muted-ink">{answer}</p>
          </details>)}
        </div>
      </section>)}
    </div>
  </ShellFrame>;
}
