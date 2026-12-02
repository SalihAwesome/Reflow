'use client';

import { SafetyLink } from '../../../components/daily-use/guide';
import { ShellFrame } from '../../../components/shell/frame';
import { useShellLanguage } from '../../../components/shell/runtime';
import { Message } from '../../../lib/messages';

const block = 'rounded-control bg-line/60';

export default function Loading() {
  const lang = useShellLanguage();
  return <ShellFrame lang={lang} screen="daily">
    <div className="space-y-8">
      <div className="space-y-4">
        <h1 className="text-title font-semibold"><Message id="daily-use.title" lang={lang} params={{}} /></h1>
        <SafetyLink lang={lang} />
      </div>
      <p role="status" className="sr-only"><Message id="daily-use.loading" lang={lang} params={{}} /></p>
      <div aria-hidden="true" className="space-y-3">
        <div className={block + ' h-7 w-3/5'} />
        <div className={block + ' h-5 w-4/5'} />
        <div className="divide-y divide-line overflow-hidden rounded-panel border border-line bg-surface">
          <div className="grid grid-cols-2 gap-3 px-4 py-4">
            {[0, 1].map((field) => <div key={field} className="space-y-2">
              <div className={block + ' h-5 w-24'} /><div className={block + ' h-tap'} />
            </div>)}
          </div>
          <div className="grid gap-2 px-4 py-4 compact:grid-cols-2">
            {[0, 1, 2, 3].map((option) => <div key={option} className={block + ' h-tap'} />)}
          </div>
          <div className="flex gap-2 px-4 py-4"><div className={block + ' h-tap grow'} /><div className={block + ' h-tap grow'} /></div>
        </div>
      </div>
      <div aria-hidden="true" className="space-y-3">
        <div className={block + ' h-7 w-2/5'} />
        <ul className="divide-y divide-line overflow-hidden rounded-panel border border-line bg-surface">
          {[0, 1, 2].map((row) => <li key={row} className="flex items-start gap-3 px-4 py-3">
            <div className="flex-1 space-y-2">
              <div className={block + ' h-7 w-1/2'} />
              <div className="flex gap-2"><div className={block + ' h-tap w-28'} /><div className={block + ' h-tap w-28'} /></div>
            </div>
            <div className={block + ' h-7 w-16 shrink-0'} />
          </li>)}
        </ul>
      </div>
    </div>
  </ShellFrame>;
}
