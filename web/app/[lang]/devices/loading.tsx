'use client';

import { ShellFrame } from '../../../components/shell/frame';
import { useShellLanguage } from '../../../components/shell/runtime';
import { Message } from '../../../lib/messages';

export default function Loading() {
  const lang = useShellLanguage();
  return <ShellFrame lang={lang} screen="devices">
    <p role="status" className="text-body"><Message id="tag-device.loading" lang={lang} params={{}} /></p>
  </ShellFrame>;
}
