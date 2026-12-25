'use client';

import { useId, useState, useTransition, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { CalendarClock, Check, CircleCheck, CircleX, Clock3, ListChecks, TriangleAlert, Undo2 } from 'lucide-react';
import { now as appNow } from '../../lib/clock';
import { parseUtcTime } from '../../lib/contracts';
import { doseCopy } from '../../lib/daily-use/dose-copy';
import type { DailyDose } from '../../lib/daily-use/history';
import { formatTime } from '../../lib/daily-use/history-copy';
import type { DoseUpdate } from '../../lib/daily-use/occurrence';
import {
  clockValue, doseOpens, doseStage, lastTaken, namedTime, onTime, staged, takenAround, takenEarly, type StagedDose,
} from '../../lib/daily-use/stage';
import { Message } from '../../lib/messages';
import { forgetUnsentDose, recordDose, withUnsent } from '../../lib/offline/client';
import type { ShellLanguage } from '../../lib/shell/routes';
import { cn } from '../../lib/utils';
import { useUnsentDoses, WaitingDose } from '../offline/unsent-doses';
import { clockTone, DoseClock, type RowState } from '../patient-plan/day-view';
import { usePlanClock } from '../patient-plan/runtime';
import { patientSlots } from '../patient-plan/slots';
import { Button } from '../ui/button';

type Dose = DailyDose & { waiting: boolean };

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

// False means that neither the server nor the phone kept the answer.
async function send(patientId: string, dose: DailyDose, status: DoseUpdate['status'], at?: number) {
  const outcome = await recordDose(patientId, dose, status, at);
  // The message beside the dose tells the patient now, so the list of refused doses does not repeat it.
  if (outcome === 'refused') await forgetUnsentDose(dose.id);
  return outcome === 'refused' || outcome === 'failed' ? false : outcome;
}

// The patient says when they took the dose. "onTaken" gets no time when they leave "now" as it is.
function TookAt({ lang, dose, now, saving, primary, onTaken }: {
  lang: ShellLanguage; dose: Dose; now: number | undefined; saving: boolean; primary?: boolean;
  onTaken: (at: number | undefined) => void;
}) {
  const copy = doseCopy[lang];
  const id = useId();
  const [picked, setPicked] = useState<string | null>(null);
  const [early, setEarly] = useState(false);
  return <form className="space-y-2" onSubmit={(event) => {
    event.preventDefault();
    if (picked === null && now !== undefined) return onTaken(undefined);
    if (!picked) return;
    const at = namedTime(Date.parse(dose.scheduledAt), picked, now ?? appNow().getTime());
    setEarly(at === null);
    if (at !== null) onTaken(at);
  }}>
    <label htmlFor={id} className="block text-body font-semibold">{copy.tookAt}</label>
    <input id={id} type="time" dir="ltr" required value={picked ?? (now === undefined ? '' : clockValue(now))}
      onChange={(event) => { setPicked(event.target.value); setEarly(false); }}
      className="min-h-tap w-full rounded-control border border-line bg-surface px-3 text-body text-ink" />
    <Button type="submit" variant={primary ? 'default' : 'inverse'} disabled={saving} className={cn('w-full', quiet)}>
      {copy.alreadyTook}<span className="sr-only"><bdi>{dose.name}</bdi></span>
    </Button>
    {early && <p role="alert" className="text-body">{copy.notComeYet}</p>}
  </form>;
}

type Question = 'early' | 'change' | { at: number; earlier: number } | null;

function DoseRow({ lang, patientId, dose, all, state, now, clockUnavailable, onWaiting }: {
  lang: ShellLanguage; patientId: string; dose: Dose; all: readonly StagedDose[]; state: RowState; now: number | undefined;
  clockUnavailable: boolean; onWaiting: () => Promise<void>;
}) {
  const lit = state === 'next';
  const copy = doseCopy[lang];
  const router = useRouter();
  const [saving, startSaving] = useTransition();
  const [failed, setFailed] = useState(false);
  const [asking, setAsking] = useState<Question>(null);
  const current = staged(dose);
  const stage = now === undefined ? undefined : doseStage(current, now);
  const undoable = now !== undefined && now < Date.parse(dose.closesAt);
  const earlier = recorded(dose) ? null : lastTaken(all, current);
  const planned = formatTime(current.time, lang);

  function mark(status: DoseUpdate['status'], at?: number) {
    startSaving(async () => {
      const outcome = await send(patientId, dose, status, at);
      setFailed(!outcome);
      if (!outcome) return;
      setAsking(null);
      if (outcome === 'waiting') await onWaiting();
      else router.refresh();
    });
  }

  function take(at?: number) {
    const when = at ?? now ?? appNow().getTime();
    const other = takenAround(all, current, when);
    if (other === null) mark('taken', at);
    else setAsking({ at: when, earlier: other });
  }

  const main = { variant: lit ? 'inverse' : 'default', disabled: saving, className: cn('text-body', lit && 'focus-visible:outline-paper') } as const;
  const second = {
    variant: lit ? 'default' : 'inverse', disabled: saving,
    className: cn('border text-body', lit ? 'border-brand-on-dark focus-visible:outline-paper' : 'border-line'),
  } as const;
  const back = <Button variant="inverse" className={quiet} onClick={() => setAsking(null)}>
    <Message id="daily-use.early-no" lang={lang} params={{}} />
  </Button>;
  const notTaken = <Button {...second} disabled={saving || dose.log?.status === 'not-taken'} onClick={() => mark('not-taken')}>
    <Message id="daily-use.not-taken" lang={lang} params={{}} />
  </Button>;
  const change = asking === 'change';
  const ask = (text: string) => <p role="status" className="text-body">{text}</p>;
  const takenAt = current.takenAt;

  let body: ReactNode;
  if (typeof asking === 'object' && asking) {
    body = <>
      {ask(copy.again.replace('{time}', formatTime(asking.earlier, lang)))}
      <div className="grid grid-cols-2 gap-2">
        <Button {...main} onClick={() => setAsking(null)}><Message id="daily-use.early-no" lang={lang} params={{}} /></Button>
        <Button {...second} onClick={() => mark('taken', asking.at)}>{copy.againYes}</Button>
      </div>
    </>;
  } else if (recorded(dose) && !change) {
    const advice = undoable && takenEarly(current) ? copy.takenEarly.replace('{time}', planned)
      : takenAt === null ? copy.missed : null;
    body = <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p role="status" className={cn('flex items-center gap-2 text-body font-semibold', takenAt === null ? 'text-amber-ink' : 'text-green-ink')}>
          {takenAt === null ? <CircleX size={21} aria-hidden="true" className="shrink-0" /> : <CircleCheck size={21} aria-hidden="true" className="shrink-0" />}
          {takenAt === null ? <Message id="daily-use.not-taken" lang={lang} params={{}} />
            : <Message id="daily-use.taken-at" lang={lang} params={{ time: parseUtcTime(dose.log!.taken_at!) }} />}
        </p>
        <Button variant="inverse" disabled={saving} className={quiet} onClick={() => undoable ? mark('cleared') : setAsking('change')}>
          <Undo2 size={19} aria-hidden="true" className="directional-icon shrink-0" />
          <Message id={undoable ? 'daily-use.undo' : 'daily-use.change'} lang={lang} params={{}} />
          <span className="sr-only"><bdi>{dose.name}</bdi></span>
        </Button>
      </div>
      {advice && <p className="flex items-start gap-2 rounded-control bg-amber-surface p-3 text-body text-amber-ink">
        <TriangleAlert size={20} aria-hidden="true" className="mt-1 shrink-0" />{advice}
      </p>}
    </>;
  } else if (now === undefined) {
    // Without the time nothing says whether this dose is due, so the patient names the time.
    body = clockUnavailable && <>
      {dose.log?.status !== 'taken' && <TookAt lang={lang} dose={dose} now={undefined} saving={saving} onTaken={take} />}
      {change && <div className="grid grid-cols-2 gap-2">{notTaken}{back}</div>}
    </>;
  } else if (stage === 'not-yet') {
    body = asking === 'early' ? <>
      <p role="status" className="rounded-control bg-amber-surface p-3 text-body text-amber-ink">
        {copy.earlyTitle + ' ' + copy.earlyText.replace('{time}', planned)}
      </p>
      <Button {...main} className={cn('w-full', main.className)} onClick={() => setAsking(null)}>{copy.wait}</Button>
      <TookAt lang={lang} dose={dose} now={now} saving={saving} onTaken={take} />
    </> : <div className="flex flex-wrap items-center justify-between gap-2">
      <p className={cn('text-body', lit ? 'text-brand-on-dark' : 'text-muted-ink')}>
        <span className="block font-semibold">{copy.notYet}</span>
        {copy.opens.replace('{time}', formatTime(doseOpens(current), lang))}
      </p>
      <Button variant="inverse" className={quiet} onClick={() => setAsking('early')}>
        {copy.alreadyTook}<span className="sr-only"><bdi>{dose.name}</bdi></span>
      </Button>
    </div>;
  } else if (stage === 'past') {
    body = <>
      {ask(takenAt === null ? copy.past.replace('{time}', planned) : copy.change.replace('{time}', formatTime(takenAt, lang)))}
      {dose.log?.status !== 'taken' && <div className="grid grid-cols-2 gap-2">
        <Button {...main} onClick={() => take(onTime(current.time))}>{copy.onTime}</Button>
        <Button {...second} onClick={() => take()}>{copy.justNow}</Button>
      </div>}
      <div className="grid grid-cols-2 gap-2">
        {dose.log?.status !== 'not-taken' && notTaken}
        {change && back}
      </div>
    </>;
  } else {
    body = <div className="grid grid-cols-2 gap-2">
      <Button {...main} disabled={saving || dose.log?.status === 'taken'} onClick={() => take()}>
        <Check size={20} className="shrink-0" aria-hidden="true" />
        <Message id="daily-use.taken" lang={lang} params={{}} />
      </Button>
      {/* Before its time a dose can't be missed yet. */}
      {now >= current.time && notTaken}
      {change && back}
    </div>;
  }

  return <li className={cn('space-y-3 p-4', lit && 'bg-brand-deep text-paper')} aria-busy={saving || undefined}>
    <div className="flex items-center justify-between gap-3">
      <p className="min-w-0 wrap-anywhere text-body font-semibold"><bdi>{dose.name}</bdi></p>
      <span>
        <span className="sr-only"><Message id="daily-use.dose-time" lang={lang} params={{ time: parseUtcTime(dose.scheduledAt) }} /></span>
        <time aria-hidden="true" dateTime={dose.scheduledAt}>
          <DoseClock time={current.time} lang={lang} className={clockTone(state)} />
        </time>
      </span>
    </div>
    {earlier !== null && <p className={cn('text-body', lit ? 'text-brand-on-dark' : 'text-muted-ink')}>
      {copy.lastTaken.replace('{time}', formatTime(earlier, lang))}
    </p>}
    {body}
    {dose.waiting && <WaitingDose lang={lang} />}
    {saving && <p role="status" className="sr-only"><Message id="daily-use.saving" lang={lang} params={{}} /></p>}
    {failed && <p role="alert"><Message id="daily-use.save-error" lang={lang} params={{}} /></p>}
  </li>;
}

// One answer for several medicines that are due together. It stays away when one of them needs its own question.
function TakeAll({ lang, patientId, open, all, now, onWaiting }: {
  lang: ShellLanguage; patientId: string; open: readonly Dose[]; all: readonly StagedDose[]; now: number;
  onWaiting: () => Promise<void>;
}) {
  const copy = doseCopy[lang];
  const router = useRouter();
  const [saving, startSaving] = useTransition();
  const [failed, setFailed] = useState(false);
  const offered = open.length >= 2 && !open.some((dose) => takenAround(all, staged(dose), now) !== null);
  // A failure stays on screen also when the answers that were saved leave nothing to offer.
  if (!offered && !failed) return null;
  const label = open.length === 2 ? copy.bothTaken
    : copy.allTaken.replace('{count}', new Intl.NumberFormat(lang, { numberingSystem: lang === 'ar' ? 'arab' : 'latn' }).format(open.length));

  function take(atItsTime: boolean) {
    startSaving(async () => {
      const at = atItsTime ? onTime(Date.parse(open[0].scheduledAt)) : undefined;
      // A dose that needs its own question at the time to record stays open.
      const clear = open.filter((dose) => takenAround(all, staged(dose), at ?? now) === null);
      const outcomes = await Promise.all(clear.map((dose) => send(patientId, dose, 'taken', at)));
      setFailed(outcomes.includes(false));
      if (outcomes.includes('waiting')) await onWaiting();
      else router.refresh();
    });
  }

  return <li className="space-y-3 p-4" aria-busy={saving || undefined}>
    {!offered ? null : doseStage(staged(open[0]), now) === 'due' ? <Button disabled={saving} className="w-full text-body" onClick={() => take(false)}>
      <ListChecks size={20} className="shrink-0" aria-hidden="true" />{label}
    </Button> : <>
      <p className="text-body font-semibold">{label}</p>
      <div className="grid grid-cols-2 gap-2">
        {([[copy.onTime, true], [copy.justNow, false]] as const).map(([answer, atItsTime]) =>
          <Button key={answer} variant="inverse" disabled={saving} className={quiet} aria-label={label + ' ' + answer}
            onClick={() => take(atItsTime)}>{answer}</Button>)}
      </div>
    </>}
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
  const { time, clockUnavailable } = usePlanClock();
  const { unsent, reload } = useUnsentDoses(patientId);
  const doses = recordedDoses && withUnsent(recordedDoses, unsent);
  const all = doses?.map(staged) ?? [];
  const now = time?.getTime();
  const due = doses && now !== undefined ? dueDose(doses, now) : undefined;
  const stateOf = (dose: DailyDose): RowState => dose.id === due ? 'next' : recorded(dose) ? 'past' : 'later';
  return <section aria-labelledby="daily-doses-heading" className="space-y-3">
    <h2 id="daily-doses-heading" className="flex items-center gap-2 text-section font-bold">
      <Clock3 size={21} aria-hidden="true" />
      <Message id="daily-use.doses" lang={lang} params={{}} />
    </h2>
    {clockUnavailable && <p role="status" className="text-body text-muted-ink">
      <Message id="patient-plan.clock-error" lang={lang} params={{}} />
    </p>}
    {doses?.length ? <div className="overflow-hidden rounded-panel border border-line bg-surface">
      {groups.map(({ slot, Icon, tone, label }) => {
        const rows = doses.filter((dose) => dose.slot === slot);
        return rows.length > 0 && <section key={label} className="border-b border-line last:border-b-0">
          <h3 className={cn('flex items-center gap-2 px-4 py-3 text-body font-bold', tone)}>
            <Icon size={22} aria-hidden="true" /><Message id={label} lang={lang} params={{}} />
          </h3>
          <ul className="divide-y divide-line">
            {rows.flatMap((dose, index) => {
              const at = Date.parse(dose.scheduledAt);
              const together = now !== undefined && at <= now && dose.scheduledAt !== rows[index - 1]?.scheduledAt;
              return [
                together && <TakeAll key={'all-' + dose.id} lang={lang} patientId={patientId} all={all} now={now} onWaiting={reload}
                  open={rows.filter((row) => row.scheduledAt === dose.scheduledAt && !recorded(row))} />,
                <DoseRow key={dose.id} lang={lang} patientId={patientId} dose={dose} all={all}
                  state={stateOf(dose)} now={now} clockUnavailable={clockUnavailable} onWaiting={reload} />,
              ];
            })}
          </ul>
        </section>;
      })}
    </div> : <p className="rounded-panel border border-line bg-surface p-4 text-body text-muted-ink">
      <Message id={doses ? 'daily-use.dose-empty' : 'daily-use.schedule-unavailable'} lang={lang} params={{}} />
    </p>}
  </section>;
}
