'use client';

import { useParams } from 'next/navigation';
import { ShellFrame } from '../../../../components/shell/frame';
import { monitorMarkup } from '../../../../lib/monitoring/copy';
import { monitorHref } from '../../../../lib/monitoring/routes';

export default function Loading() {
  const lang = useParams().lang === 'ar' ? 'ar' : 'en';
  return <ShellFrame lang={lang} screen="console"
    consoleSubpage={{ alternateHref: monitorHref(lang === 'en' ? 'ar' : 'en'), monitoring: true }}>
    <div className="mb-5 flex min-h-tap items-center">
      <h1 className="text-title font-semibold">{monitorMarkup[lang].board}</h1>
    </div>
    <div role="status" aria-busy="true">
      <span className="sr-only">{monitorMarkup[lang].loading}</span>
      <div aria-hidden="true">
        <div className="mb-5 grid grid-cols-3 divide-x divide-line rounded-panel border border-line bg-surface">
          {[0, 1, 2].map((cell) => <div key={cell} className="grid gap-2 px-3 py-3 sm:px-5">
            <div className="h-10 w-10 rounded-control bg-line/60" />
            <div className="h-5 w-3/4 max-w-28 rounded-control bg-line/60" />
          </div>)}
        </div>
        <div className="overflow-clip rounded-panel border border-line bg-surface">
          <div className="h-9 border-b border-line bg-canvas" />
          <div className="divide-y divide-line">
            {[0, 1, 2, 3].map((row) => <div key={row} className="grid gap-3 px-3 py-3 sm:px-5">
              <div className="flex items-start gap-4">
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="h-6 w-2/5 rounded-control bg-line/60" />
                  <div className="h-6 w-24 rounded-pill bg-line/60 md:hidden" />
                </div>
                <div className="hidden h-6 w-28 rounded-pill bg-line/60 md:block" />
                <div className="h-5 flex-1 rounded-control bg-line/60" />
                <div className="grid justify-items-end gap-1.5">
                  <div className="h-7 w-16 rounded-control bg-line/60" />
                  <div className="h-4 w-20 rounded-control bg-line/60" />
                </div>
              </div>
              <div className="flex gap-2">
                <div className="h-12 w-24 rounded-control bg-line/60" />
                <div className="h-12 w-28 rounded-control bg-line/60" />
              </div>
            </div>)}
          </div>
        </div>
      </div>
    </div>
  </ShellFrame>;
}
