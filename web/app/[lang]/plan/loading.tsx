'use client';

import { PatientPlanNotice } from '../../../components/patient-plan/state';
import { ShellFrame } from '../../../components/shell/frame';
import { useShellLanguage } from '../../../components/shell/runtime';
import { shellCopy } from '../../../lib/shell/copy';

export default function Loading() {
  const lang = useShellLanguage();
  return <ShellFrame lang={lang} screen="plan">
    <div className="space-y-5">
      <h1 className="text-title font-semibold">{shellCopy[lang].screens.plan[0]}</h1>
      <div className="space-y-4">
        <div aria-hidden="true" className="space-y-2">
          <div className="h-7 w-48 rounded-control bg-line/60" />
          <div className="h-5 w-3/5 rounded-control bg-line/60" />
        </div>
        <PatientPlanNotice lang={lang} localScreen="plan" state="loading" />
      </div>
    </div>
  </ShellFrame>;
}
