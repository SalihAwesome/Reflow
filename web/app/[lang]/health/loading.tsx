'use client';

import { useParams } from 'next/navigation';
import { IntakeRouteState } from '../../../components/intake/route-state';

export default function HealthLoading() {
  const lang = useParams().lang === 'ar' ? 'ar' : 'en';
  return <IntakeRouteState lang={lang} screen="health" state="loading" />;
}
