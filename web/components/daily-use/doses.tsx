'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Clock3, Minus } from 'lucide-react';
import { saveDose } from '../../lib/daily-use/actions';
import type { DoseLogEntry, DoseUpdate } from '../../lib/daily-use/occurrence';
import { parseUtcTime } from '../../lib/contracts';
import { Message } from '../../lib/messages';
import type { ShellLanguage } from '../../lib/shell/routes';
import { cn } from '../../lib/utils';
import { usePlanClock } from '../patient-plan/runtime';
import { Button } from '../ui/button';
import { CheckPop } from '../ui/motion';

export type DailyDose = Omit<DoseUpdate, 'status'> & { id: string; name: string; log: DoseLogEntry | undefined };

type RowState = 'taken' | 'not-taken' | 'due' | 'open';

const recorded = (dose: DailyDose) => dose.log?.status === 'taken' || dose.log?.status === 'not-taken';

// The latest unrecorded dose whose time has come; the first listed wins a tie.
function dueDose(doses: readonly DailyDose[], at: number) {
  let due: DailyDose | undefined;
  for (const dose of doses) {
    const time = Date.parse(dose.scheduledAt);
    if (!recorded(dose) && time <= at && (!due || time > Date.parse(due.scheduledAt))) due = dose;
  }
  return due?.id;
}

const chip = 'inline-flex min-h-tap items-center gap-2 rounded-control px-3 text-ui font-semibold';

function DoseRow({ lang, dose, state }: { lang: ShellLanguage; dose: DailyDose; state: RowState }) {
  const router = useRouter();
  const [pending, setPending] = useState<DoseUpdate['status'] | null>(null);
  const [failed, setFailed] = useState(false);
  const lit = state === 'due';

  async function mark(status: DoseUpdate['status']) {
    const { versionId, lineId, scheduledAt } = dose;
    setPending(status);
    const saved = await saveDose({ versionId, lineId, scheduledAt, status }).catch(() => false);
    setFailed(!saved);
    setPending(null);
    if (saved) router.refresh();
  }

  const label = (status: DoseUpdate['status']) =>
    <Message id={pending === status ? 'daily-use.saving' : 'daily-use.' + status} lang={lang} params={{}} />;

  return <li className={cn('flex items-start gap-3 px-4 py-3',
    lit && 'on-board bg-board text-board-ink', state === 'taken' && 'text-muted-ink')}>
    <div className="min-w-0 flex-1 space-y-2">
      <p className="wrap-anywhere text-body font-semibold"><bdi>{dose.name}</bdi></p>
      <div className="flex flex-wrap gap-2">
        {state === 'taken' && dose.log?.taken_at
          ? <p role="status" className={cn(chip, 'bg-green-surface text-green-ink')}>
            <CheckPop><Check size={20} aria-hidden="true" /></CheckPop>
            <Message id="daily-use.taken-at" lang={lang} params={{ time: parseUtcTime(dose.log.taken_at) }} />
          </p>
          : <Button disabled={pending !== null || state === 'taken'} onClick={() => void mark('taken')}
            variant={lit ? 'inverse' : 'default'} className="grow compact:grow-0">
            {state === 'taken' && <Check size={20} aria-hidden="true" />}{label('taken')}
          </Button>}
        {state === 'not-taken'
          ? <p role="status" className={cn(chip, 'bg-unscheduled-surface text-unscheduled-ink')}>
            <Minus size={20} aria-hidden="true" />
            <Message id="daily-use.not-taken" lang={lang} params={{}} />
          </p>
          : <Button variant="outline" disabled={pending !== null} onClick={() => void mark('not-taken')}
            className={cn('grow compact:grow-0', lit && 'border-board-line bg-board text-board-ink hover:border-board-muted hover:bg-board-raised active:bg-board-raised')}>
            {label('not-taken')}
          </Button>}
      </div>
      {pending && <p role="status" className="sr-only"><Message id="daily-use.saving" lang={lang} params={{}} /></p>}
      {failed && <p role="alert" className={cn('text-ui font-semibold', lit ? 'text-lamp' : 'text-red-ink')}>
        <Message id="daily-use.save-error" lang={lang} params={{}} />
      </p>}
    </div>
    <span className={'board-figures shrink-0 text-time font-semibold tabular-nums '
      + (lit ? 'text-lamp' : state === 'taken' ? 'text-muted-ink' : 'text-ink')}>
      <span className="sr-only"><Message id="daily-use.dose-time" lang={lang} params={{ time: parseUtcTime(dose.scheduledAt) }} /></span>
      <time aria-hidden="true" dir="ltr" dateTime={dose.scheduledAt}>
        <Message id="patient-plan.time" lang={lang} params={{ time: parseUtcTime(dose.scheduledAt) }} />
      </time>
    </span>
  </li>;
}

export function DailyDoses({ lang, doses }: { lang: ShellLanguage; doses: DailyDose[] | null }) {
  const { time } = usePlanClock();
  const due = doses && time ? dueDose(doses, time.getTime()) : undefined;
  const stateOf = (dose: DailyDose): RowState => dose.log?.status === 'taken' ? 'taken'
    : dose.log?.status === 'not-taken' ? 'not-taken' : dose.id === due ? 'due' : 'open';
  return <section aria-labelledby="daily-doses-heading" className="space-y-3">
    <h2 id="daily-doses-heading" className="flex items-center gap-2 text-section font-semibold">
      <Clock3 size={22} aria-hidden="true" className="text-muted-ink" />
      <Message id="daily-use.doses" lang={lang} params={{}} />
    </h2>
    {doses?.length ? <ul className="divide-y divide-line overflow-hidden rounded-panel border border-line bg-surface shadow-lift">
      {doses.map((dose) => <DoseRow key={dose.id} lang={lang} dose={dose} state={stateOf(dose)} />)}
    </ul> : <p className="rounded-panel border border-line bg-surface px-4 py-3 text-body text-muted-ink">
      <Message id={doses ? 'daily-use.dose-empty' : 'daily-use.schedule-unavailable'} lang={lang} params={{}} />
    </p>}
  </section>;
}
