'use client';

import { PlanSkeleton } from '../../../components/patient-plan/skeleton';
import { ShellFrame } from '../../../components/shell/frame';
import { PageHeader } from '../../../components/shell/page-header';
import { useShellLanguage } from '../../../components/shell/runtime';
import { shellCopy } from '../../../lib/shell/copy';

export default function Loading() {
  const lang = useShellLanguage();
  return <ShellFrame lang={lang} screen="plan">
    <div className="space-y-5">
      <PageHeader lang={lang} title={shellCopy[lang].screens.plan} />
      <PlanSkeleton lang={lang} />
    </div>
  </ShellFrame>;
}
