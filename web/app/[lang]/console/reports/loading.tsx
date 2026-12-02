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
    <div className="mb-5 flex min-h-tap items-center">
      <h1 className="text-title font-semibold"><Message id="ramadan.reports" lang={lang} params={{}} /></h1>
    </div>
    <div role="status" aria-busy="true">
      <span className="sr-only"><Message id="ramadan.loading" lang={lang} params={{}} /></span>
      <div aria-hidden="true" className="space-y-6">
        <div className="overflow-clip rounded-panel border border-line bg-surface">
          <div className="border-b border-line px-4 py-3"><div className="h-7 w-48 rounded-control bg-line/60" /></div>
          <div className="divide-y divide-line">
            {[0, 1, 2].map((row) => <div key={row} className="flex items-center justify-between gap-4 px-4 py-3">
              <div className="h-5 w-2/5 rounded-control bg-line/60" />
              <div className="h-7 w-12 rounded-control bg-line/60" />
            </div>)}
          </div>
        </div>
        <div className="overflow-clip rounded-panel border border-line bg-surface">
          <div className="border-b border-line px-4 py-3 sm:px-5"><div className="h-7 w-44 rounded-control bg-line/60" /></div>
          <div className="h-9 border-b border-line bg-canvas" />
          <div className="divide-y divide-line">
            {[0, 1, 2, 3].map((row) => <div key={row} className="flex items-start gap-4 px-3 py-3 sm:px-5">
              <div className="min-w-0 flex-1 space-y-2">
                <div className="h-6 w-2/5 rounded-control bg-line/60" />
                <div className="h-5 w-3/5 rounded-control bg-line/60" />
              </div>
              {[0, 1, 2].map((cell) => <div key={cell} className="flex w-1/6 justify-end"><div className="h-7 w-10 rounded-control bg-line/60" /></div>)}
            </div>)}
          </div>
        </div>
      </div>
    </div>
  </ShellFrame>;
}
