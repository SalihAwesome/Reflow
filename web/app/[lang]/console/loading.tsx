'use client';

import { useParams } from 'next/navigation';
import { reviewCopy } from '../../../components/console-review/copy';
import { ShellFrame } from '../../../components/shell/frame';
import { shellCopy } from '../../../lib/shell/copy';

export default function LoadingConsole() {
  const lang = useParams().lang === 'ar' ? 'ar' : 'en';
  return <ShellFrame lang={lang} screen="console">
    <h1 className="text-title font-bold">{shellCopy[lang].screens.console[0]}</h1>
    <p role="status" className="mt-4 rounded-panel border border-line bg-surface p-4 text-ui text-muted-ink">{reviewCopy[lang].loading}</p>
  </ShellFrame>;
}
