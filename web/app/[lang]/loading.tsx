'use client';

import { usePathname } from 'next/navigation';
import { ShellFrame } from '../../components/shell/frame';
import { useShellLanguage } from '../../components/shell/runtime';
import { shellCopy } from '../../lib/shell/copy';

const block = 'rounded-control bg-line/60';
const boardBlock = 'rounded-control bg-board-muted/20';

export default function Loading() {
  const lang = useShellLanguage();
  const devices = usePathname().endsWith('/devices');
  return (
    <ShellFrame lang={lang} screen={devices ? 'devices' : 'home'}>
      <div role="status" className="space-y-6">
        <span className="sr-only">{shellCopy[lang].loading}</span>
        <div aria-hidden="true" className={'h-10 w-40 ' + block} />
        {devices ? <div aria-hidden="true" className="divide-y divide-line overflow-hidden rounded-panel border border-line bg-surface">
          {[0, 1, 2].map((row) => <div key={row} className="flex items-center justify-between gap-3 px-4 py-3">
            <div className="grow space-y-2">
              <div className={'h-5 w-2/5 ' + block} />
              <div className={'h-4 w-1/4 ' + block} />
            </div>
            <div className={'h-7 w-16 ' + block} />
          </div>)}
        </div> : <>
          <div aria-hidden="true" className="overflow-hidden rounded-panel bg-board shadow-panel">
            <div className="flex justify-between gap-4 border-b border-board-line px-5 py-3">
              <div className={'h-4 w-32 ' + boardBlock} />
              <div className={'h-4 w-24 ' + boardBlock} />
            </div>
            <div className="space-y-4 p-5">
              <div className={'h-7 w-36 ' + boardBlock} />
              <div className={'h-14 w-44 ' + boardBlock} />
              <div className={'h-5 w-3/5 ' + boardBlock} />
              <div className={'h-tap ' + boardBlock} />
            </div>
          </div>
          <div aria-hidden="true" className={'h-tap ' + block} />
        </>}
      </div>
    </ShellFrame>
  );
}
