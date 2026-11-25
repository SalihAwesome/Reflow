'use client';

import { useParams } from 'next/navigation';
import { Message } from '../../../lib/messages';

export default function Loading() {
  const lang = useParams().lang === 'ar' ? 'ar' : 'en';
  return <main className="shell-gutter mx-auto my-6 max-w-patient space-y-4" aria-busy="true">
    <h1 className="text-title font-bold"><Message id="caregiver.title" lang={lang} params={{}} /></h1>
    <p role="status" className="text-body text-muted-ink"><Message id="caregiver.loading" lang={lang} params={{}} /></p>
  </main>;
}
