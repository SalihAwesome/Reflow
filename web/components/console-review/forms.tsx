'use client';

import { useActionState, useState, type ReactNode } from 'react';
import { Check, ChevronDown, CircleAlert, NotebookPen, PenLine, Plus, Send } from 'lucide-react';
import { Button } from '../ui/button';
import { Message } from '../../lib/messages';
import { approveReview, editReview, reviewRedFlags, signInPharmacist } from '../../lib/console-review/actions';
import type { ApprovalInput, EditInput, ReviewedLine, StartDraftInput } from '../../lib/console-review/model';
import type { ShellLanguage } from '../../lib/shell/routes';
import { reviewCopy } from './copy';

const control = 'min-h-tap w-full rounded-control border border-line-strong bg-paper px-3 text-body text-ink';
const field = 'grid gap-1 text-ui font-semibold';
const actionErrors = {
  changed: 'review.changed', blocked: 'review.blocked', unavailable: 'review.actionError',
  'cleanup-pending': 'review.cleanupPending',
} as const;

export const disclosureSummary = 'press-feedback inline-flex min-h-tap cursor-pointer list-none items-center gap-2 rounded-control border border-line-strong bg-surface px-3 text-ui font-semibold text-ink hover:border-brand hover:bg-brand-soft active:bg-brand-soft';

export function DisclosureChevron() {
  return <ChevronDown size={18} aria-hidden="true" className="shrink-0 text-muted-ink transition-transform group-open:rotate-180 motion-reduce:transition-none" />;
}

export function ReviewMessage({ id, lang }: { id: string; lang: ShellLanguage }) {
  return <p role="alert" className="flex items-start gap-2 rounded-control border border-line bg-surface px-3 py-2 text-ui text-ink">
    <CircleAlert size={18} aria-hidden="true" className="mt-0.5 shrink-0 text-muted-ink" />
    <span><Message id={id} lang={lang} params={{}} /></span>
  </p>;
}

export function ReviewSignIn({ lang }: { lang: ShellLanguage }) {
  const copy = reviewCopy[lang];
  const [message, action, pending] = useActionState(signInPharmacist.bind(null, lang), null);
  return (
    <form action={action} aria-busy={pending} className="grid max-w-patient gap-4 rounded-panel border border-line bg-surface p-5 sm:p-6">
      <h2 className="text-section font-semibold">{copy.signIn}</h2>
      <label className={field}>{copy.email}
        <input name="email" type="email" dir="ltr" autoComplete="username" className={control} required />
      </label>
      <label className={field}>{copy.password}
        <input name="password" type="password" autoComplete="current-password" className={control} required />
      </label>
      {message && <ReviewMessage id={message} lang={lang} />}
      <Button type="submit" disabled={pending} className="justify-self-start">{pending ? copy.pending : copy.enter}</Button>
    </form>
  );
}

function ReviewAction({ lang, children, label, icon, disabled, primary = false, submit }: {
  lang: ShellLanguage; children?: ReactNode; label: string; icon?: ReactNode; disabled?: boolean; primary?: boolean;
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
      <Button type="submit" variant={primary ? 'default' : 'outline'} disabled={disabled || pending} className="justify-self-start">
        {!pending && icon}{pending ? copy.pending : label}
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
    icon={cleanup ? undefined : <Check size={18} aria-hidden="true" />}
    primary disabled={disabled} submit={() => approveReview(target)} />;
}

export function FastingSignOff({ lang, target }: { lang: ShellLanguage; target: ApprovalInput }) {
  return <ReviewAction lang={lang} label={reviewCopy[lang].signFasting} icon={<PenLine size={18} aria-hidden="true" />}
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
  const Icon = additional ? Plus : PenLine;
  return (
    <details className="group open:basis-full">
      <summary className={disclosureSummary}>
        <Icon size={18} aria-hidden="true" className="shrink-0 text-brand" />{title}<DisclosureChevron />
      </summary>
      <div className="pt-3">
        <ReviewAction lang={lang} label={copy.save} primary disabled={!slot} submit={async (data) => !slot ? { kind: 'blocked' } : editReview({
          ...target, kind: 'schedule', lineId: line.id,
          schedule: {
            slot, clock: optionalText(data.get('clock')), beforeMealMinutes: optionalNumber(data.get('beforeMeal')),
            dose: Number(data.get('dose')), unit: 'prescribed-dose', prescriber: optionalText(data.get('prescriber')),
            strength: optionalText(data.get('strength')), frequency: optionalNumber(data.get('frequency')),
            additional,
          },
        } satisfies EditInput)}>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <label className={field}>{copy.timing}
              <select className={control} value={slot} required onChange={(event) => {
                const value = event.target.value;
                if (value === 'fixed-clock' || value === 'iftar' || value === 'suhoor' || value === 'night') setSlot(value);
              }}>
                <option value="" disabled>{copy.chooseTiming}</option>
                {Object.entries(copy.slots).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
                <option value="fixed-clock">{copy.fixed}</option>
              </select>
            </label>
            {slot === 'fixed-clock' && <label className={field}>{copy.time}
              <input name="clock" type="time" className={control + ' board-figures'} required defaultValue={!additional && line.timing?.kind === 'fixed-clock'
                && typeof line.timing.localTime === 'string' ? line.timing.localTime : undefined} />
            </label>}
            {slot === 'suhoor' && <label className={field}>{copy.beforeMeal}
              <input name="beforeMeal" type="number" step="1" className={control + ' board-figures'} defaultValue={!additional && line.timing?.kind === 'before-meal'
                && typeof line.timing.minutes === 'number' ? line.timing.minutes : undefined} />
            </label>}
            <label className={field}>{copy.dose}
              <input name="dose" type="number" step="any" className={control + ' board-figures'}
                defaultValue={additional ? undefined : line.dose_quantity ?? undefined} required />
            </label>
            {line.missingStrength && <label className={field}>{copy.strength}
              <input name="strength" className={control} maxLength={120} required />
            </label>}
            {line.missingFrequency && <label className={field}>{copy.frequency}
              <input name="frequency" type="number" step="1" className={control + ' board-figures'} required />
            </label>}
            {(line.requires_prescriber || line.missingFrequency) && <label className={field}>{copy.prescriber}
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
    <div className="flex flex-wrap items-start gap-2">
      {line.editable ? <Schedule lang={lang} line={line} target={target} />
        : <p className="flex min-h-tap basis-full items-center gap-2 text-ui text-muted-ink">
          <CircleAlert size={18} aria-hidden="true" className="shrink-0" />{copy.confirmationNeeded}
        </p>}
      {line.editable && line.canAddDose && <Schedule lang={lang} line={line} target={target} additional />}
      {canSign && <ReviewAction lang={lang} label={copy.sign} icon={<Check size={18} aria-hidden="true" />}
        submit={() => editReview({ ...target, kind: 'sign', lineId: line.id } satisfies EditInput)} />}
      {canSend && <ReviewAction lang={lang} label={copy.send} icon={<Send size={18} aria-hidden="true" className="directional-icon" />}
        submit={() => editReview({ ...target, kind: 'send', lineId: line.id } satisfies EditInput)} />}
      <details className="group open:basis-full">
        <summary className={disclosureSummary}>
          <NotebookPen size={18} aria-hidden="true" className="shrink-0 text-brand" />{copy.note}<DisclosureChevron />
        </summary>
        <div className="pt-3">
          <ReviewAction lang={lang} label={copy.save} primary submit={(form) => editReview({
            ...target, kind: 'note', lineId: line.id, note: optionalText(form.get('note')) ?? '',
          } satisfies EditInput)}>
            <label className={field}>{copy.noteLabel}
              <textarea name="note" rows={3} className={control + ' py-2'} maxLength={2000} required />
            </label>
          </ReviewAction>
        </div>
      </details>
    </div>
  );
}
