'use client';

import { useParams } from 'next/navigation';
import { Message } from '../../../lib/messages';

const block = 'rounded-control bg-line/60';

export default function Loading() {
  const lang = useParams().lang === 'ar' ? 'ar' : 'en';
  return <main className="shell-gutter mx-auto my-6 max-w-patient space-y-8" aria-busy="true">
    <div className="space-y-2">
      <h1 className="text-title font-semibold"><Message id="caregiver.title" lang={lang} params={{}} /></h1>
      <p role="status" className="sr-only"><Message id="caregiver.loading" lang={lang} params={{}} /></p>
      <div aria-hidden="true" className={block + ' h-5 w-4/5'} />
    </div>
    <div aria-hidden="true" className="space-y-3">
      <div className="space-y-2"><div className={block + ' h-7 w-2/5'} /><div className={block + ' h-5 w-1/3'} /></div>
      <ul className="divide-y divide-line overflow-hidden rounded-panel border border-line bg-surface">
        {[0, 1, 2].map((row) => <li key={row} className="flex items-start gap-3 px-4 py-3">
          <div className="flex-1 space-y-2"><div className={block + ' h-6 w-1/3'} /><div className={block + ' h-5 w-3/5'} /></div>
          <div className={block + ' h-7 w-16 shrink-0'} />
        </li>)}
      </ul>
    </div>
  </main>;
}
