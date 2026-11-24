'use client';

import { useParams } from 'next/navigation';
import { MonitorState } from '../../../../components/monitoring/panels';
import { monitorMarkup } from '../../../../lib/monitoring/copy';

export default function Loading() {
  const lang = useParams().lang === 'ar' ? 'ar' : 'en';
  return <div className="shell-gutter mx-auto my-6 max-w-console">
    <h1 className="mb-5 text-title font-bold">{monitorMarkup[lang].board}</h1>
    <MonitorState lang={lang} kind="loading" href="" />
  </div>;
}
