'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Clock3 } from 'lucide-react';
import { saveDose } from '../../lib/daily-use/actions';
import type { DoseLogEntry, DoseUpdate } from '../../lib/daily-use/occurrence';
import { parseUtcTime } from '../../lib/contracts';
import { Message } from '../../lib/messages';
import type { ShellLanguage } from '../../lib/shell/routes';
import { cn } from '../../lib/utils';
import { clockTone, DoseClock, type RowState } from '../patient-plan/day-view';
import { usePlanClock } from '../patient-plan/runtime';
import { Button } from '../ui/button';

export type DailyDose = Omit<DoseUpdate, 'status'> & { id: string; name: string; log: DoseLogEntry | undefined };

// The latest unrecorded dose whose time has come; the first listed wins a tie.
const recorded = (dose: DailyDose) => dose.log?.status === 'taken' || dose.log?.status === 'not-taken';

function dueDose(doses: readonly DailyDose[], at: number) {
  let due: DailyDose | undefined;
  for (const dose of doses) {
    const time = Date.parse(dose.scheduledAt);
    if (!recorded(dose) && time <= at && (!due || time > Date.parse(due.scheduledAt))) due = dose;
  }
  return due?.id;
}

function DoseRow({ lang, dose, state }: { lang: ShellLanguage; dose: DailyDose; state: RowState }) {
  const lit = state === 'next';
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  async function mark(status: DoseUpdate['status']) {
    const { versionId, lineId, scheduledAt } = dose;
    setPending(true);
    const saved = await saveDose({ versionId, lineId, scheduledAt, status }).catch(() => false);
    setFailed(!saved);
    setPending(false);
    if (saved) router.refresh();
  }

  return <li className={cn('space-y-3 p-4', lit && 'bg-brand-deep text-paper')}>
    <div className="flex items-center justify-between gap-3">
      <p className="min-w-0 wrap-anywhere text-body font-semibold"><bdi>{dose.name}</bdi></p>
      <span>
        <span className="sr-only"><Message id="daily-use.dose-time" lang={lang} params={{ time: parseUtcTime(dose.scheduledAt) }} /></span>
        <time aria-hidden="true" dateTime={dose.scheduledAt}>
          <DoseClock time={Date.parse(dose.scheduledAt)} lang={lang} className={clockTone(state)} />
        </time>
      </span>
    </div>
    {dose.log?.taken_at && <p role="status" className="text-body text-green-ink">
      <Message id="daily-use.taken-at" lang={lang}
        params={{ time: parseUtcTime(dose.log.taken_at) }} />
    </p>}
    {dose.log?.status === 'not-taken' && <p role="status" className="text-body text-muted-ink">
      <Message id="daily-use.not-taken" lang={lang} params={{}} />
    </p>}
    <div className="grid grid-cols-2 gap-2">
      <Button variant={lit ? 'inverse' : 'default'} disabled={pending || dose.log?.status === 'taken'}
        onClick={() => void mark('taken')} className={cn('text-body', lit && 'focus-visible:outline-paper')}>
        <Check size={20} className="shrink-0" aria-hidden="true" />
        <Message id="daily-use.taken" lang={lang} params={{}} />
      </Button>
      <Button variant={lit ? 'default' : 'inverse'} disabled={pending || dose.log?.status === 'not-taken'} onClick={() => void mark('not-taken')}
        className={cn('border text-body', lit ? 'border-brand-on-dark focus-visible:outline-paper' : 'border-line')}>
        <Message id="daily-use.not-taken" lang={lang} params={{}} />
      </Button>
    </div>
    {pending && <p role="status"><Message id="daily-use.saving" lang={lang} params={{}} /></p>}
    {failed && <p role="alert"><Message id="daily-use.save-error" lang={lang} params={{}} /></p>}
  </li>;
}

export function DailyDoses({ lang, doses }: { lang: ShellLanguage; doses: DailyDose[] | null }) {
  const { time } = usePlanClock();
  const due = doses && time ? dueDose(doses, time.getTime()) : undefined;
  const stateOf = (dose: DailyDose): RowState => dose.id === due ? 'next' : recorded(dose) ? 'past' : 'later';
  return <section aria-labelledby="daily-doses-heading" className="space-y-3">
    <h2 id="daily-doses-heading" className="flex items-center gap-2 text-section font-bold">
      <Clock3 size={21} aria-hidden="true" />
      <Message id="daily-use.doses" lang={lang} params={{}} />
    </h2>
    {doses?.length ? <ul className="divide-y divide-line overflow-hidden rounded-panel border border-line bg-surface">
      {doses.map((dose) => <DoseRow key={dose.id} lang={lang} dose={dose} state={stateOf(dose)} />)}
    </ul> : <p className="rounded-panel border border-line bg-surface p-4 text-body text-muted-ink">
      <Message id={doses ? 'daily-use.dose-empty' : 'daily-use.schedule-unavailable'} lang={lang} params={{}} />
    </p>}
  </section>;
}
