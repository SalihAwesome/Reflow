import { CircleAlert } from 'lucide-react';
import { accountCopy } from '../../lib/accounts/copy';
import type { ShellLanguage } from '../../lib/shell/routes';

export function DemoWarning({ lang }: { lang: ShellLanguage }) {
  return <p className="flex items-start gap-2 rounded-control bg-fake-surface p-3 text-body text-fake-ink">
    <CircleAlert size={20} className="mt-1 shrink-0" aria-hidden="true" />{accountCopy[lang].demoWarning}
  </p>;
}
