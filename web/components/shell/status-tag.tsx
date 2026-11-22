import { Database, FlaskConical } from 'lucide-react';
import { shellCopy } from '../../lib/shell/copy';
import type { ShellLanguage } from '../../lib/shell/routes';
import { cn } from '../../lib/utils';

const tags = {
  fake: { Icon: Database, colors: 'bg-fake-surface text-fake-ink' },
  simulated: { Icon: FlaskConical, colors: 'bg-simulated-surface text-simulated-ink' },
};

export function StatusTag({ kind, lang }: { kind: keyof typeof tags; lang: ShellLanguage }) {
  const { Icon, colors } = tags[kind];
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-pill px-2 py-1 text-caption font-semibold', colors)}>
      <Icon size={15} aria-hidden="true" />
      {shellCopy[lang][kind]}
    </span>
  );
}
