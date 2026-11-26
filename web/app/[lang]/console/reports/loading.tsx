'use client';

import { useParams } from 'next/navigation';
import { ShellFrame } from '../../../../components/shell/frame';
import { Message } from '../../../../lib/messages';
import { reportsHref } from '../../../../lib/shell/routes';

export default function LoadingReports() {
  const lang = useParams().lang === 'ar' ? 'ar' : 'en';
  return <ShellFrame lang={lang} screen="console" consoleSubpage={{
    alternateHref: reportsHref(lang === 'ar' ? 'en' : 'ar'),
  }}>
    <h1 className="text-title font-bold"><Message id="ramadan.reports" lang={lang} params={{}} /></h1>
    <p role="status" className="mt-4 rounded-panel border border-line bg-surface p-4 text-ui text-muted-ink">
      <Message id="ramadan.loading" lang={lang} params={{}} />
    </p>
  </ShellFrame>;
}
