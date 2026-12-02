'use client';

import { useParams } from 'next/navigation';
import { ShellFrame } from '../../../components/shell/frame';
import { scanCopy } from '../../../lib/reading/scan-copy';
import { shellCopy } from '../../../lib/shell/copy';

const block = 'rounded-control bg-line/60';

export default function LoadingScan() {
  const lang = useParams().lang === 'ar' ? 'ar' : 'en';
  return (
    <ShellFrame lang={lang} screen="scan">
      <div className="space-y-5">
        <h1 className="text-title font-semibold">{shellCopy[lang].screens.scan[0]}</h1>
        <div role="status" className="space-y-3">
          <span className="sr-only">{scanCopy[lang].loading}</span>
          <div aria-hidden="true" className="space-y-3">
            <div className={'h-5 w-3/4 ' + block} />
            <div className="grid aspect-4/3 w-full place-items-center rounded-panel border border-line bg-surface">
              <div className="size-16 rounded-panel bg-line/60" />
            </div>
            <div className={'h-4 w-2/3 ' + block} />
            <div className={'h-tap ' + block} />
          </div>
        </div>
      </div>
    </ShellFrame>
  );
}
