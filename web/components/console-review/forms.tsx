'use client';

import { useActionState, useState, type ReactNode } from 'react';
import { Button } from '../ui/button';
import { Message } from '../../lib/messages';
import { approveReview, editReview, reviewRedFlags, signInPharmacist } from '../../lib/console-review/actions';
import type { ApprovalInput, EditInput, ReviewedLine, StartDraftInput } from '../../lib/console-review/model';
import type { ShellLanguage } from '../../lib/shell/routes';
import { reviewCopy } from './copy';

const control = 'min-h-tap w-full rounded-control border border-line bg-surface px-3 py-2 text-ui text-ink';
const secondary = 'border border-line bg-surface text-brand-deep hover:bg-brand-soft active:bg-brand-soft';
const actionErrors = {
  changed: 'review.changed', blocked: 'review.blocked', unavailable: 'review.actionError',
  'cleanup-pending': 'review.cleanupPending',
} as const;

export function ReviewMessage({ id, lang }: { id: string; lang: ShellLanguage }) {
  return <p role="alert" className="rounded-control border border-line bg-surface p-3 text-ui text-ink"><Message id={id} lang={lang} params={{}} /></p>;
}

export function ReviewSignIn({ lang }: { lang: ShellLanguage }) {
  const copy = reviewCopy[lang];
  const [message, action, pending] = useActionState(signInPharmacist.bind(null, lang), null);
  return (
    <form action={action} className="grid max-w-patient gap-4 rounded-panel border border-line bg-surface p-5">
      <h2 className="text-section font-semibold">{copy.signIn}</h2>
      <label className="grid gap-1 text-ui font-medium">{copy.email}
        <input name="email" type="email" dir="ltr" autoComplete="username" className={control} required />
      </label>
      <label className="grid gap-1 text-ui font-medium">{copy.password}
        <input name="password" type="password" autoComplete="current-password" className={control} required />
      </label>
      {message && <ReviewMessage id={message} lang={lang} />}
      <Button type="submit" disabled={pending} className="justify-self-start">{pending ? copy.pending : copy.enter}</Button>
    </form>
  );
}

function ReviewAction({ lang, children, label, disabled, primary = false, submit }: {
  lang: ShellLanguage; children?: ReactNode; label: string; disabled?: boolean; primary?: boolean;
  submit: (data: FormData) => ReturnType<typeof editReview>;
}) {
  const copy = reviewCopy[lang];
  const [error, action, pending] = useActionState(async (_error: string | null, form: FormData) => {
    const result = await submit(form);
    if (result.kind === 'saved' || result.kind === 'approved' || result.kind === 'cleanup-pending') {
      window.location.reload();
      return null;
    }
    return actionErrors[result.kind];
  }, null);
  return (
    <form action={action} className="grid min-w-0 gap-2" aria-busy={pending}>
      {children}
      <Button type="submit" disabled={disabled || pending} className={primary ? 'justify-self-start' : secondary + ' justify-self-start'}>
        {pending ? copy.pending : label}
      </Button>
      {error && <ReviewMessage id={error} lang={lang} />}
    </form>
  );
}

export function ReviewApproval({ lang, target, disabled, cleanup }: {
  lang: ShellLanguage; target: ApprovalInput; disabled?: boolean; cleanup: boolean;
}) {
  const copy = reviewCopy[lang];
  return <ReviewAction lang={lang} label={cleanup ? copy.pendingCleanup : copy.approve}
    primary disabled={disabled} submit={() => approveReview(target)} />;
}

export function FastingSignOff({ lang, target }: { lang: ShellLanguage; target: ApprovalInput }) {
  return <ReviewAction lang={lang} label={reviewCopy[lang].signFasting}
    submit={() => editReview({ ...target, kind: 'sign-fasting' } satisfies EditInput)} />;
}

export function RedFlagDraft({ lang, target }: { lang: ShellLanguage; target: StartDraftInput }) {
  return <ReviewAction lang={lang} label={reviewCopy[lang].reviewRedFlags} primary submit={() => reviewRedFlags(target)} />;
}

type Slot = 'suhoor' | 'iftar' | 'night' | 'fixed-clock';
const optionalNumber = (value: FormDataEntryValue | null) => value === '' || value === null ? null : Number(value);
const optionalText = (value: FormDataEntryValue | null) => typeof value === 'string' && value.trim() ? value.trim() : null;

function Schedule({ lang, line, target, additional = false }: {
  lang: ShellLanguage; line: ReviewedLine; target: ApprovalInput; additional?: boolean;
}) {
  const copy = reviewCopy[lang];
  const [slot, setSlot] = useState<Slot | ''>(additional ? '' : line.timing?.kind === 'fixed-clock' ? 'fixed-clock' : line.slot ?? '');
  const title = additional ? copy.add : line.requires_prescriber ? copy.record : line.kind === 'unscheduled' ? copy.resolve : copy.schedule;
  return (
    <details className="rounded-control border border-line bg-canvas px-3">
      <summary className="cursor-pointer py-3 text-ui font-semibold text-brand-deep">{title}</summary>
      <div className="pb-3">
        <ReviewAction lang={lang} label={copy.save} disabled={!slot} submit={async (data) => !slot ? { kind: 'blocked' } : editReview({
          ...target, kind: 'schedule', lineId: line.id,
          schedule: {
            slot, clock: optionalText(data.get('clock')), beforeMealMinutes: optionalNumber(data.get('beforeMeal')),
            dose: Number(data.get('dose')), unit: 'prescribed-dose', prescriber: optionalText(data.get('prescriber')),
            strength: optionalText(data.get('strength')), frequency: optionalNumber(data.get('frequency')),
            additional,
          },
        } satisfies EditInput)}>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-ui font-medium">{copy.timing}
              <select className={control} value={slot} required onChange={(event) => {
                const value = event.target.value;
                if (value === 'fixed-clock' || value === 'iftar' || value === 'suhoor' || value === 'night') setSlot(value);
              }}>
                <option value="" disabled>{copy.chooseTiming}</option>
                {Object.entries(copy.slots).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
                <option value="fixed-clock">{copy.fixed}</option>
              </select>
            </label>
            {slot === 'fixed-clock' && <label className="grid gap-1 text-ui font-medium">{copy.time}
              <input name="clock" type="time" className={control} required defaultValue={!additional && line.timing?.kind === 'fixed-clock'
                && typeof line.timing.localTime === 'string' ? line.timing.localTime : undefined} />
            </label>}
            {slot === 'suhoor' && <label className="grid gap-1 text-ui font-medium">{copy.beforeMeal}
              <input name="beforeMeal" type="number" step="1" className={control} defaultValue={!additional && line.timing?.kind === 'before-meal'
                && typeof line.timing.minutes === 'number' ? line.timing.minutes : undefined} />
            </label>}
            <label className="grid gap-1 text-ui font-medium">{copy.dose}
              <input name="dose" type="number" step="any" className={control}
                defaultValue={additional ? undefined : line.dose_quantity ?? undefined} required />
            </label>
            {line.missingStrength && <label className="grid gap-1 text-ui font-medium">{copy.strength}
              <input name="strength" className={control} maxLength={120} required />
            </label>}
            {line.missingFrequency && <label className="grid gap-1 text-ui font-medium">{copy.frequency}
              <input name="frequency" type="number" step="1" className={control} required />
            </label>}
            {(line.requires_prescriber || line.missingFrequency) && <label className="grid gap-1 text-ui font-medium">{copy.prescriber}
              <input name="prescriber" className={control} maxLength={120} required={line.requires_prescriber} />
            </label>}
          </div>
        </ReviewAction>
      </div>
    </details>
  );
}

export function LineActions({ lang, line, target }: { lang: ShellLanguage; line: ReviewedLine; target: ApprovalInput }) {
  const copy = reviewCopy[lang];
  const canSign = line.kind === 'scheduled' && line.editable && !line.signed_by;
  const canSend = line.kind === 'waiting-for-prescriber' && !line.sent;
  return (
    <div className="grid gap-3">
      {line.editable ? <Schedule lang={lang} line={line} target={target} />
        : <p className="text-ui text-muted-ink">{copy.confirmationNeeded}</p>}
      {line.editable && line.canAddDose && <Schedule lang={lang} line={line} target={target} additional />}
      {(canSign || canSend) && <div className="flex flex-wrap gap-2">
        {canSign && <ReviewAction lang={lang} label={copy.sign}
          submit={() => editReview({ ...target, kind: 'sign', lineId: line.id } satisfies EditInput)} />}
        {canSend && <ReviewAction lang={lang} label={copy.send}
          submit={() => editReview({ ...target, kind: 'send', lineId: line.id } satisfies EditInput)} />}
      </div>}
      <details className="px-1">
        <summary className="cursor-pointer py-2 text-ui text-brand-deep underline underline-offset-4">{copy.note}</summary>
        <div className="pb-3">
          <ReviewAction lang={lang} label={copy.save} submit={(form) => editReview({
            ...target, kind: 'note', lineId: line.id, note: optionalText(form.get('note')) ?? '',
          } satisfies EditInput)}>
            <label className="grid gap-1 text-ui font-medium">{copy.noteLabel}
              <textarea name="note" className={control} maxLength={2000} required />
            </label>
          </ReviewAction>
        </div>
      </details>
    </div>
  );
}
