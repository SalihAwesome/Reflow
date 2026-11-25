'use client';

import { PatientPlanNotice } from '../../../components/patient-plan/state';
import { ShellFrame } from '../../../components/shell/frame';
import { useShellLanguage } from '../../../components/shell/runtime';

export default function Loading() {
  const lang = useShellLanguage();
  return <ShellFrame lang={lang} screen="plan">
    <PatientPlanNotice lang={lang} localScreen="plan" state="loading" />
  </ShellFrame>;
}
