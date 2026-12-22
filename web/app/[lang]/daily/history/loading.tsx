'use client';

import { ShellFrame } from '../../../../components/shell/frame';
import { PageHeader } from '../../../../components/shell/page-header';
import { useShellLanguage } from '../../../../components/shell/runtime';
import { historyCopy } from '../../../../lib/daily-use/history-copy';

export default function Loading() {
  const lang = useShellLanguage();
  const copy = historyCopy[lang];
  return <ShellFrame lang={lang} screen="daily">
    <div className="space-y-6">
      <PageHeader lang={lang} title={copy.title} intro={copy.intro} />
      <p role="status" className="rounded-panel border border-line bg-surface p-4 text-body text-muted-ink">{copy.loading}</p>
    </div>
  </ShellFrame>;
}
