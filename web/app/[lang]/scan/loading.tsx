'use client';

import { useParams } from 'next/navigation';
import { ShellFrame } from '../../../components/shell/frame';
import { scanCopy } from '../../../lib/reading/scan-copy';
import { shellCopy } from '../../../lib/shell/copy';

export default function LoadingScan() {
  const lang = useParams().lang === 'ar' ? 'ar' : 'en';
  return (
    <ShellFrame lang={lang} screen="scan">
      <h1 className="text-title font-bold">{shellCopy[lang].screens.scan[0]}</h1>
      <p role="status" className="mt-4 rounded-panel border border-line bg-surface p-4 text-body text-muted-ink">
        {scanCopy[lang].loading}
      </p>
    </ShellFrame>
  );
}
