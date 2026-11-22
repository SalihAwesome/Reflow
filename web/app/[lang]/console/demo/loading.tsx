'use client';

import { demoCopy } from '../../../../components/demo-clock/copy';
import { useShellLanguage } from '../../../../components/shell/runtime';

export default function LoadingDemoClock() {
  const copy = demoCopy[useShellLanguage()];
  return <p role="status" className="shell-gutter mx-auto max-w-console py-6 text-ui">{copy.loading}</p>;
}
