'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { CalendarClock, Check, CircleCheck, CircleX, Clock3, Undo2 } from 'lucide-react';
import { parseUtcTime } from '../../lib/contracts';
import type { DailyDose } from '../../lib/daily-use/history';
import type { DoseUpdate } from '../../lib/daily-use/occurrence';
import { Message } from '../../lib/messages';
import { forgetUnsentDose, recordDose, withUnsent } from '../../lib/offline/client';
import type { ShellLanguage } from '../../lib/shell/routes';
import { cn } from '../../lib/utils';
import { useUnsentDoses, WaitingDose } from '../offline/unsent-doses';
import { clockTone, DoseClock, type RowState } from '../patient-plan/day-view';
import { usePlanClock } from '../patient-plan/runtime';
import { patientSlots } from '../patient-plan/slots';
import { Button } from '../ui/button';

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

const quiet = 'border border-line text-body';

function DoseRow({ lang, patientId, dose, state, now, onWaiting }: {
  lang: ShellLanguage; patientId: string; dose: DailyDose & { waiting: boolean }; state: RowState; now: number | undefined;
  onWaiting: () => Promise<void>;
}) {
  const lit = state === 'next';
  const router = useRouter();
  const [saving, startSaving] = useTransition();
  const [failed, setFailed] = useState(false);
  const [asking, setAsking] = useState<'early' | 'change' | null>(null);
  const early = !recorded(dose) && now !== undefined && now < Date.parse(dose.scheduledAt);
  const undoable = now !== undefined && now < Date.parse(dose.closesAt);

  function mark(status: DoseUpdate['status']) {
    startSaving(async () => {
      const outcome = await recordDose(patientId, dose, status);
      const failure = outcome === 'refused' || outcome === 'failed';
      setFailed(failure);
      // The message beside the dose tells the patient now, so the list of refused doses does not repeat it.
      if (outcome === 'refused') await forgetUnsentDose(dose.id);
      if (failure) return;
      setAsking(null);
      if (outcome === 'waiting') await onWaiting();
      else router.refresh();
    });
  }

  const time = parseUtcTime(dose.scheduledAt);
  return <li className={cn('space-y-3 p-4', lit && 'bg-brand-deep text-paper')} aria-busy={saving || undefined}>
    <div className="flex items-center justify-between gap-3">
      <p className="min-w-0 wrap-anywhere text-body font-semibold"><bdi>{dose.name}</bdi></p>
      <span>
        <span className="sr-only"><Message id="daily-use.dose-time" lang={lang} params={{ time }} /></span>
        <time aria-hidden="true" dateTime={dose.scheduledAt}>
          <DoseClock time={Date.parse(dose.scheduledAt)} lang={lang} className={clockTone(state)} />
        </time>
      </span>
    </div>
    {recorded(dose) && asking !== 'change' ? <div className="flex flex-wrap items-center justify-between gap-2">
      <p role="status" className={cn('flex items-center gap-2 text-body font-semibold', dose.log?.taken_at ? 'text-green-ink' : 'text-amber-ink')}>
        {dose.log?.taken_at ? <CircleCheck size={21} aria-hidden="true" className="shrink-0" /> : <CircleX size={21} aria-hidden="true" className="shrink-0" />}
        {dose.log?.taken_at ? <Message id="daily-use.taken-at" lang={lang} params={{ time: parseUtcTime(dose.log.taken_at) }} />
          : <Message id="daily-use.not-taken" lang={lang} params={{}} />}
      </p>
      <Button variant="inverse" disabled={saving} className={quiet} onClick={() => undoable ? mark('cleared') : setAsking('change')}>
        <Undo2 size={19} aria-hidden="true" className="directional-icon shrink-0" />
        <Message id={undoable ? 'daily-use.undo' : 'daily-use.change'} lang={lang} params={{}} />
        <span className="sr-only"><bdi>{dose.name}</bdi></span>
      </Button>
    </div> : early && asking !== 'early' ? <Button variant="inverse" className={quiet} onClick={() => setAsking('early')}>
      <Message id="daily-use.early" lang={lang} params={{}} /><span className="sr-only"><bdi>{dose.name}</bdi></span>
    </Button> : <>
      {early && <p role="status" className="text-body"><Message id="daily-use.early-question" lang={lang} params={{ time }} /></p>}
      <div className="grid grid-cols-2 gap-2">
        <Button variant={lit ? 'inverse' : 'default'} disabled={saving || dose.log?.status === 'taken'}
          onClick={() => mark('taken')} className={cn('text-body', lit && 'focus-visible:outline-paper')}>
          <Check size={20} className="shrink-0" aria-hidden="true" />
          <Message id={early ? 'daily-use.early-yes' : 'daily-use.taken'} lang={lang} params={{}} />
        </Button>
        {early ? <Button variant="inverse" disabled={saving} className={quiet} onClick={() => setAsking(null)}>
          <Message id="daily-use.early-no" lang={lang} params={{}} />
        </Button> : <Button variant={lit ? 'default' : 'inverse'} disabled={saving || dose.log?.status === 'not-taken'} onClick={() => mark('not-taken')}
          className={cn('border text-body', lit ? 'border-brand-on-dark focus-visible:outline-paper' : 'border-line')}>
          <Message id="daily-use.not-taken" lang={lang} params={{}} />
        </Button>}
      </div>
    </>}
    {dose.waiting && <WaitingDose lang={lang} />}
    {saving && <p role="status" className="sr-only"><Message id="daily-use.saving" lang={lang} params={{}} /></p>}
    {failed && <p role="alert"><Message id="daily-use.save-error" lang={lang} params={{}} /></p>}
  </li>;
}

const groups = [
  ...patientSlots.map(({ id, Icon, tone }) => ({ slot: id, Icon, tone, label: 'plan.slot.' + id })),
  { slot: null, Icon: CalendarClock, tone: 'bg-brand-soft text-brand-deep', label: 'patient-plan.fixed' },
];

export function DailyDoses({ lang, patientId, doses: recordedDoses }: {
  lang: ShellLanguage; patientId: string; doses: DailyDose[] | null;
}) {
  const { time } = usePlanClock();
  const { unsent, reload } = useUnsentDoses(patientId);
  const doses = recordedDoses && withUnsent(recordedDoses, unsent);
  const now = time?.getTime();
  const due = doses && now !== undefined ? dueDose(doses, now) : undefined;
  const stateOf = (dose: DailyDose): RowState => dose.id === due ? 'next' : recorded(dose) ? 'past' : 'later';
  return <section aria-labelledby="daily-doses-heading" className="space-y-3">
    <h2 id="daily-doses-heading" className="flex items-center gap-2 text-section font-bold">
      <Clock3 size={21} aria-hidden="true" />
      <Message id="daily-use.doses" lang={lang} params={{}} />
    </h2>
    {doses?.length ? <div className="overflow-hidden rounded-panel border border-line bg-surface">
      {groups.map(({ slot, Icon, tone, label }) => {
        const rows = doses.filter((dose) => dose.slot === slot);
        return rows.length > 0 && <section key={label} className="border-b border-line last:border-b-0">
          <h3 className={cn('flex items-center gap-2 px-4 py-3 text-body font-bold', tone)}>
            <Icon size={22} aria-hidden="true" /><Message id={label} lang={lang} params={{}} />
          </h3>
          <ul className="divide-y divide-line">
            {rows.map((dose) => <DoseRow key={dose.id} lang={lang} patientId={patientId} dose={dose}
              state={stateOf(dose)} now={now} onWaiting={reload} />)}
          </ul>
        </section>;
      })}
    </div> : <p className="rounded-panel border border-line bg-surface p-4 text-body text-muted-ink">
      <Message id={doses ? 'daily-use.dose-empty' : 'daily-use.schedule-unavailable'} lang={lang} params={{}} />
    </p>}
  </section>;
}
