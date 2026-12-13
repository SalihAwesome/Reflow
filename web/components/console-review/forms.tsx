'use client';

import { startTransition, useActionState, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { ArrowRight, CircleAlert, Plus, Stethoscope } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '../ui/button';
import { AccessField } from '../ui/access-field';
import { Message } from '../../lib/messages';
import { approveReview, editReview, reviewRedFlags, signInPharmacist } from '../../lib/console-review/actions';
import type { ApprovalInput, EditInput, MedicineReview, ReviewDetail, ReviewedLine, ReviewResult, StartDraftInput } from '../../lib/console-review/model';
import type { ShellLanguage } from '../../lib/shell/routes';
import { cn } from '../../lib/utils';
import { findingLabel, reviewCopy } from './copy';

const control = 'min-h-tap w-full rounded-control border border-line bg-paper px-3 py-2 text-ui text-ink';
export const secondary = 'border border-line bg-surface text-brand-deep hover:bg-brand-soft active:bg-brand-soft';
const label = 'grid content-start gap-1 text-ui font-medium';
const errors = {
  changed: 'review.changed', blocked: 'review.blocked', unavailable: 'review.actionError', 'signed-out': 'review.signedOut',
} as const;

export function ReviewMessage({ id, lang }: { id: string; lang: ShellLanguage }) {
  return <p role="alert" className="rounded-control border border-line bg-surface p-3 text-ui text-ink"><Message id={id} lang={lang} params={{}} /></p>;
}

export function ReviewSignIn({ lang }: { lang: ShellLanguage }) {
  const copy = reviewCopy[lang];
  const [message, action, pending] = useActionState(signInPharmacist.bind(null, lang), null);
  return (
    <form action={action} aria-busy={pending} className="grid min-w-0 max-w-patient gap-4 rounded-panel border border-line bg-surface p-4 sm:p-6">
      <h2 className="flex items-center gap-3 text-section font-bold text-brand-deep">
        <Stethoscope size={24} className="shrink-0 text-brand" aria-hidden="true" />{copy.signIn}
      </h2>
      <AccessField label={copy.email} compact name="email" type="email" dir="ltr" autoComplete="username" required />
      <AccessField label={copy.password} compact name="password" type="password" autoComplete="current-password" required />
      {message && <ReviewMessage id={message} lang={lang} />}
      <Button type="submit" disabled={pending} className="rounded-pill py-3">
        {pending ? copy.pending : copy.enter}
        <ArrowRight size={20} className="directional-icon shrink-0" aria-hidden="true" />
      </Button>
    </form>
  );
}

// The patient's header stays at the top of the page, where a toast would cover it.
const belowHeader = { position: 'bottom-center' } as const;

function ReviewAction({ lang, children, action: text, primary = true, submit }: {
  lang: ShellLanguage; children?: ReactNode; action: string; primary?: boolean; submit: (data: FormData) => Promise<ReviewResult>;
}) {
  const copy = reviewCopy[lang];
  const form = useRef<HTMLFormElement>(null);
  const [failure, action, pending] = useActionState(async (_previous: ReviewResult | null, data: FormData) => {
    const result = await submit(data);
    if (result.kind === 'saved') toast.success(copy.saved, belowHeader);
    else if (result.kind === 'approved' || result.kind === 'cleanup-pending') toast.success(copy.approvedToast, belowHeader);
    else {
      // The refresh can replace this form together with its error.
      if (result.kind === 'changed') toast.error(<Message id={errors.changed} lang={lang} params={{}} />, belowHeader);
      return result;
    }
    form.current?.reset();
    return null;
  }, null);
  return (
    <form ref={form} action={action} className="grid min-w-0 gap-3" aria-busy={pending} onSubmit={(event) => {
      // React clears the fields after every form action, so a refused save would lose what was typed.
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      startTransition(() => action(data));
    }}>
      {children}
      <Button type="submit" disabled={pending} className={cn('justify-self-start', !primary && secondary)}>
        {pending ? copy.pending : text}
      </Button>
      {failure && failure.kind in errors && <div role="alert" className="flex items-start gap-2 rounded-control bg-amber-surface p-3 text-ui text-amber-ink">
        <CircleAlert size={20} className="mt-0.5 shrink-0" aria-hidden="true" />
        {failure.kind === 'blocked' && failure.reasons?.length
          ? <ul className="grid gap-1">{failure.reasons.map((code) => <li key={code}>{findingLabel(code, lang)}</li>)}</ul>
          : <p><Message id={errors[failure.kind as keyof typeof errors]} lang={lang} params={{}} /></p>}
      </div>}
    </form>
  );
}

export function ApprovePlan({ lang, target, cleanup = false }: { lang: ShellLanguage; target: ApprovalInput; cleanup?: boolean }) {
  return <ReviewAction lang={lang} action={reviewCopy[lang][cleanup ? 'cleanup' : 'approve']} submit={() => approveReview(target)} />;
}

export function SignFasting({ lang, target }: { lang: ShellLanguage; target: ApprovalInput }) {
  return <ReviewAction lang={lang} action={reviewCopy[lang].signFasting}
    submit={() => editReview({ ...target, kind: 'sign-fasting' } satisfies EditInput)} />;
}

export function ReviewRedFlags({ lang, target, startsPlan }: { lang: ShellLanguage; target: StartDraftInput; startsPlan: boolean }) {
  return <ReviewAction lang={lang} action={reviewCopy[lang][startsPlan ? 'startRedFlags' : 'reviewRedFlags']}
    submit={() => reviewRedFlags(target)} />;
}

const optionalText = (value: FormDataEntryValue | null) => typeof value === 'string' && value.trim() ? value.trim() : null;

// React marks a filled-in field as edited, so only a new field shows a newly saved value. A field the pharmacist typed in stays.
function SavedInput(props: ComponentProps<'input'>) {
  const [typedOn, setTypedOn] = useState<string>();
  const key = typedOn ?? String(props.defaultValue);
  return <input {...props} key={key} onChange={(event) => { setTypedOn(key); props.onChange?.(event); }} />;
}

function StrengthField({ lang, medicine }: { lang: ShellLanguage; medicine: MedicineReview }) {
  const copy = reviewCopy[lang];
  return <label className={label}>{copy.strength}
    <SavedInput name="strength" className={control} maxLength={120} required placeholder={copy.strengthHint}
      defaultValue={medicine.strength ?? medicine.strengthEntered ?? undefined} />
  </label>;
}

export function SignDoses({ lang, target, medicine, lineIds }: {
  lang: ShellLanguage; target: ApprovalInput; medicine: MedicineReview; lineIds: string[];
}) {
  const copy = reviewCopy[lang];
  return <ReviewAction lang={lang} action={lineIds.length > 1 ? copy.signAll : copy.sign} submit={(form) => editReview({
    ...target, kind: 'sign', lineIds, strength: medicine.strength ? null : optionalText(form.get('strength')),
  } satisfies EditInput)}>
    {!medicine.strength && <StrengthField lang={lang} medicine={medicine} />}
  </ReviewAction>;
}

export function ContactedPrescriber({ lang, target, line }: { lang: ShellLanguage; target: ApprovalInput; line: ReviewedLine }) {
  return <ReviewAction lang={lang} action={reviewCopy[lang].send} primary={false}
    submit={() => editReview({ ...target, kind: 'send', lineId: line.id } satisfies EditInput)} />;
}

export function Note({ lang, target, line }: { lang: ShellLanguage; target: ApprovalInput; line: ReviewedLine }) {
  const copy = reviewCopy[lang];
  return <ReviewAction lang={lang} action={copy.saveNote} primary={false} submit={(form) => editReview({
    ...target, kind: 'note', lineId: line.id, note: optionalText(form.get('note')) ?? '',
  } satisfies EditInput)}>
    <label className={label}>{copy.noteLabel}<textarea name="note" className={control} maxLength={2000} required /></label>
  </ReviewAction>;
}

const choice = 'flex min-h-tap cursor-pointer items-center gap-2 rounded-control border border-line bg-paper px-3 py-2 text-ui has-checked:border-brand has-checked:bg-brand-soft has-checked:font-semibold';

// After another pharmacist saves this dose, the fields changed here stay and the others follow the saved dose.
export function DoseForm({ lang, line, medicine, target, additional = false }: {
  lang: ShellLanguage; line: ReviewedLine; medicine: MedicineReview; target: ApprovalInput; additional?: boolean;
}) {
  const copy = reviewCopy[lang];
  const saved = additional ? undefined : line.timing?.kind === 'fixed-clock' ? 'fixed-clock' : line.slot ?? undefined;
  const [picked, setPicked] = useState<typeof saved>();
  const slot = line.timings.length === 1 ? line.timings[0].value
    : line.timings.find(({ value }) => value === (picked ?? saved))?.value;
  const chosen = line.timings.find(({ value }) => value === slot);
  return (
    <ReviewAction lang={lang} action={copy.save} submit={async (form) => !slot ? { kind: 'blocked' } : editReview({
      ...target, kind: 'schedule', lineId: line.id,
      schedule: {
        slot, clock: slot === 'fixed-clock' ? optionalText(form.get('clock')) : null,
        beforeMealMinutes: chosen?.beforeMeal ? Number(form.get('beforeMeal')) : null,
        dose: line.singleDose ? 1 : Number(form.get('dose')), unit: 'prescribed-dose',
        prescriber: optionalText(form.get('prescriber')), strength: optionalText(form.get('strength')), additional,
      },
    } satisfies EditInput)}>
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-ui font-medium">{copy.timing}</legend>
        <div className="flex flex-wrap gap-2">
          {line.timings.map(({ value }) => <label key={value} className={choice}>
            <input type="radio" name="slot" value={value} required checked={slot === value} onChange={() => setPicked(value)} className="accent-brand" />
            {value === 'fixed-clock' ? copy.fixed : copy.slots[value]}
          </label>)}
        </div>
        {chosen && !chosen.usual && <p className="text-ui text-amber-ink">{copy.unusual}</p>}
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-2">
        {slot === 'fixed-clock' && <label className={label}>{copy.time}
          <SavedInput name="clock" type="time" className={control} required onChange={() => setPicked(slot)} defaultValue={!additional && line.timing?.kind === 'fixed-clock'
            && typeof line.timing.localTime === 'string' ? line.timing.localTime : undefined} />
        </label>}
        {chosen?.beforeMeal && <label className={label}>{copy.beforeMeal}
          <SavedInput name="beforeMeal" type="number" min="1" step="1" inputMode="numeric" className={control} required onChange={() => setPicked(slot)}
            defaultValue={line.timing?.kind === 'before-meal' && typeof line.timing.minutes === 'number' ? line.timing.minutes : undefined} />
        </label>}
        {!line.singleDose && <label className={label}>{copy.dose}
          <SavedInput name="dose" type="number" min="0" step="any" inputMode="decimal" className={control} required
            max={additional ? line.remainingDoses : undefined}
            defaultValue={additional ? line.remainingDoses
              : line.dose_unit === 'prescribed-dose' ? line.dose_quantity ?? undefined : undefined} />
        </label>}
        {!medicine.strength && <StrengthField lang={lang} medicine={medicine} />}
        {line.requires_prescriber && <label className={label}>{copy.prescriber}
          <SavedInput name="prescriber" className={control} maxLength={120} required defaultValue={line.prescriber_name ?? undefined} />
        </label>}
      </div>
    </ReviewAction>
  );
}

export function AddDose(props: { lang: ShellLanguage; line: ReviewedLine; medicine: MedicineReview; target: ApprovalInput }) {
  const [open, setOpen] = useState(false);
  const copy = reviewCopy[props.lang];
  return open ? <div className="grid gap-3 rounded-control border border-line p-4">
    <p className="text-ui font-semibold">{copy.add}</p>
    <DoseForm {...props} additional />
  </div> : <Button className={cn(secondary, 'gap-2 justify-self-start')} onClick={() => setOpen(true)}>
    <Plus size={18} aria-hidden="true" />{copy.add}
  </Button>;
}

const evidenceKinds = ['box-photo', 'box-seen', 'patient', 'prescriber'] as const;

export function IdentifyMedicine({ lang, medicine, products, target }: {
  lang: ShellLanguage; medicine: MedicineReview; products: ReviewDetail['products']; target: ApprovalInput;
}) {
  const copy = reviewCopy[lang];
  const suggested = products.some(({ id }) => id === medicine.suggestedProduct) ? medicine.suggestedProduct : null;
  const entered = medicine.frequencyEntered ? Number(medicine.frequencyEntered) : NaN;
  return (
    <ReviewAction lang={lang} action={copy.saveMedicine} submit={(form) => {
      const evidence = evidenceKinds.find((kind) => kind === form.get('evidence'));
      return evidence ? editReview({
        ...target, kind: 'identify', medicineId: medicine.id, productId: String(form.get('product')),
        strength: optionalText(form.get('strength')) ?? '', frequency: Number(form.get('frequency')), evidence,
        note: optionalText(form.get('note')),
      } satisfies EditInput) : Promise.resolve({ kind: 'blocked' });
    }}>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className={label}>{copy.product}
          <select name="product" className={control} required defaultValue={(!medicine.rejected && suggested) || ''}>
            <option value="" disabled>{copy.chooseProduct}</option>
            {products.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        <StrengthField lang={lang} medicine={medicine} />
        <label className={label}>{copy.frequency}
          <input name="frequency" type="number" min="1" max="24" step="1" inputMode="numeric" className={control} required
            defaultValue={medicine.frequency ?? (Number.isInteger(entered) && entered > 0 ? entered : undefined)} />
        </label>
      </div>
      <fieldset>
        <legend className="mb-2 text-ui font-medium">{copy.howChecked}</legend>
        <div className="flex flex-wrap gap-2">
          {evidenceKinds.filter((kind) => kind !== 'box-photo' || medicine.photo === 'available').map((kind) => <label key={kind} className={choice}>
            <input type="radio" name="evidence" value={kind} required className="accent-brand" />{copy.evidenceKinds[kind]}
          </label>)}
        </div>
      </fieldset>
      <label className={label}>{medicine.rejected ? copy.noteRequired : copy.note}
        <input name="note" className={control} maxLength={2000} required={medicine.rejected} />
      </label>
    </ReviewAction>
  );
}
