'use client';

import { SafetyLink } from '../../../components/daily-use/guide';
import { ShellFrame } from '../../../components/shell/frame';
import { useShellLanguage } from '../../../components/shell/runtime';
import { Message } from '../../../lib/messages';

export default function Loading() {
  const lang = useShellLanguage();
  return <ShellFrame lang={lang} screen="daily">
    <div className="space-y-4">
      <SafetyLink lang={lang} />
      <p role="status" className="text-body"><Message id="daily-use.loading" lang={lang} params={{}} /></p>
    </div>
  </ShellFrame>;
}
