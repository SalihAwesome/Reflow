'use client';

import { PlanSkeleton } from '../../../components/patient-plan/skeleton';
import { ShellFrame } from '../../../components/shell/frame';
import { PageHeader } from '../../../components/shell/page-header';
import { useShellLanguage } from '../../../components/shell/runtime';
import { Message } from '../../../lib/messages';

export default function Loading() {
  const lang = useShellLanguage();
  return <ShellFrame lang={lang} screen="daily">
    <div className="space-y-4">
      <PageHeader lang={lang} title={<Message id="daily-use.title" lang={lang} params={{}} />} />
      <PlanSkeleton lang={lang} />
    </div>
  </ShellFrame>;
}
