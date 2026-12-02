'use client';

import { demoCopy } from '../../../../components/demo-clock/copy';
import { ShellFrame } from '../../../../components/shell/frame';
import { useShellLanguage } from '../../../../components/shell/runtime';
import { demoClockHref } from '../../../../lib/shell/routes';

export default function LoadingDemoClock() {
  const lang = useShellLanguage();
  const copy = demoCopy[lang];
  return <ShellFrame lang={lang} screen="console" consoleSubpage={{ alternateHref: demoClockHref(lang === 'ar' ? 'en' : 'ar') }}>
    <div className="mb-5 flex min-h-tap items-center">
      <h1 className="text-title font-semibold">{copy.title}</h1>
    </div>
    <div role="status" aria-busy="true">
      <span className="sr-only">{copy.loading}</span>
      <div aria-hidden="true" className="grid gap-5 lg:grid-cols-2">
        <div className="overflow-clip rounded-panel bg-board shadow-panel lg:col-span-2">
          <div className="flex justify-between gap-4 border-b border-board-line px-5 py-3 sm:px-6">
            <div className="h-5 w-32 rounded-control bg-board-muted/20" />
            <div className="h-5 w-40 rounded-control bg-board-muted/20" />
          </div>
          <div className="grid gap-2 px-5 py-5 sm:px-6">
            <div className="h-5 w-24 rounded-control bg-board-muted/20" />
            <div className="h-7 w-36 rounded-control bg-board-muted/20" />
            <div className="h-16 w-48 rounded-control bg-board-muted/20" />
          </div>
        </div>
        {[0, 1].map((panel) => <div key={panel} className="grid gap-4 rounded-panel border border-line bg-surface p-5 sm:p-6">
          <div className="h-7 w-52 rounded-control bg-line/60" />
          <div className="h-5 w-4/5 rounded-control bg-line/60" />
          <div className="flex gap-3">
            <div className="h-12 flex-1 rounded-control bg-line/60" />
            <div className="h-12 flex-1 rounded-control bg-line/60" />
          </div>
        </div>)}
      </div>
    </div>
  </ShellFrame>;
}
