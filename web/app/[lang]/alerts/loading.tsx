'use client';

import { useParams } from 'next/navigation';
import { monitorMarkup } from '../../../lib/monitoring/copy';

const block = 'rounded-control bg-line/60';

export default function Loading() {
  const lang = useParams().lang === 'ar' ? 'ar' : 'en';
  return <div className="shell-gutter mx-auto my-6 max-w-patient">
    <h1 className="mb-6 text-title font-semibold">{monitorMarkup[lang].inbox}</h1>
    <section aria-busy="true">
      <p role="status" className="sr-only">{monitorMarkup[lang].loading}</p>
      <ul aria-hidden="true" className="divide-y divide-line overflow-hidden rounded-panel border border-line bg-surface">
        {[0, 1, 2].map((row) => <li key={row} className="flex items-start gap-3 px-4 py-3">
          <div className={block + ' size-10 shrink-0'} />
          <div className="flex-1 space-y-2">
            <div className={block + ' h-6 w-3/5'} />
            <div className={block + ' h-5 w-4/5'} />
          </div>
          <div className={block + ' h-5 w-14 shrink-0'} />
        </li>)}
      </ul>
    </section>
  </div>;
}
