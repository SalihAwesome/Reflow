import { CircleAlert, CircleCheck, CircleDashed, CircleX, Clock3 } from 'lucide-react';
import type { DoseStatus } from '../../lib/daily-use/history';
import { formatTime, historyCopy } from '../../lib/daily-use/history-copy';
import type { ShellLanguage } from '../../lib/shell/routes';
import { cn } from '../../lib/utils';

const marks = {
  taken: { Icon: CircleCheck, tone: 'text-green-ink' },
  'not-taken': { Icon: CircleX, tone: 'text-amber-ink' },
  unrecorded: { Icon: CircleDashed, tone: 'text-muted-ink' },
  due: { Icon: CircleAlert, tone: 'text-brand-deep' },
  later: { Icon: Clock3, tone: 'text-muted-ink' },
} as const satisfies Record<DoseStatus, unknown>;

export function DoseStatusLabel({ status, takenAt, lang, onDark = false }: {
  status: DoseStatus; takenAt?: string | null; lang: ShellLanguage; onDark?: boolean;
}) {
  const { Icon, tone } = marks[status];
  return <span className={cn('inline-flex items-center gap-1.5 font-semibold', onDark ? 'text-paper' : tone)}>
    <Icon size={18} aria-hidden="true" className="shrink-0" />
    <span>{historyCopy[lang].status[status]}
      {status === 'taken' && takenAt && <time dateTime={takenAt} className="whitespace-nowrap tabular-nums"> {formatTime(Date.parse(takenAt), lang)}</time>}
    </span>
  </span>;
}
