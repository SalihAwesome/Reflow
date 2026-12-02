'use client';

import { useParams } from 'next/navigation';
import { reviewCopy } from '../../../components/console-review/copy';
import { ShellFrame } from '../../../components/shell/frame';
import { shellCopy } from '../../../lib/shell/copy';

export default function LoadingConsole() {
  const lang = useParams().lang === 'ar' ? 'ar' : 'en';
  return <ShellFrame lang={lang} screen="console">
    <div className="mb-5 flex min-h-tap items-center">
      <h1 className="text-title font-semibold">{shellCopy[lang].screens.console[0]}</h1>
    </div>
    <div role="status" className="overflow-clip rounded-panel border border-line bg-surface">
      <span className="sr-only">{reviewCopy[lang].loading}</span>
      <div aria-hidden="true">
        <div className="flex items-center gap-3 px-4 pt-4 sm:px-5">
          <div className="size-6 rounded-control bg-line/60" />
          <div className="h-6 w-40 rounded-control bg-line/60" />
          <div className="ms-auto h-7 w-10 rounded-pill bg-line/60" />
        </div>
        <div className="px-4 pb-4 pt-2 sm:px-5"><div className="h-5 w-3/5 rounded-control bg-line/60" /></div>
        <div className="hidden h-9 border-t border-line bg-canvas sm:block" />
        <ul className="divide-y divide-line border-t border-line">
          {[0, 1, 2, 3].map((row) => <li key={row} className="flex items-center gap-4 px-4 py-3 sm:px-5">
            <div className="min-w-0 flex-1 space-y-2">
              <div className="h-6 w-2/5 rounded-control bg-line/60" />
              <div className="flex gap-1.5">
                <div className="h-6 w-24 rounded-pill bg-line/60" />
                <div className="h-6 w-20 rounded-pill bg-line/60" />
              </div>
            </div>
            <div className="h-7 w-8 rounded-control bg-line/60" />
            <div className="size-5 rounded-control bg-line/60" />
          </li>)}
        </ul>
      </div>
    </div>
  </ShellFrame>;
}
