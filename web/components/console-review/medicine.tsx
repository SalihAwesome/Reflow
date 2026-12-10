'use client';

import { useState, type ReactNode } from 'react';
import { Check, ChevronDown, CircleAlert, Info, Phone, Pill } from 'lucide-react';
import type { ApprovalInput, Finding, MedicineReview, ReviewDetail, ReviewedLine } from '../../lib/console-review/model';
import type { ShellLanguage } from '../../lib/shell/routes';
import { cn } from '../../lib/utils';
import { Message } from '../../lib/messages';
import { Button } from '../ui/button';
import { findingLabel, reviewCopy } from './copy';
import { doseText, formatNumber, tag, timingText } from './display';
import { AddDose, ContactedPrescriber, DoseForm, IdentifyMedicine, Note, secondary, SignDoses } from './forms';
import { ReviewPhoto } from './photo';

const labelTones = {
  move: 'bg-move-surface text-move-ink', adjust: 'bg-adjust-surface text-adjust-ink',
  prescriber: 'bg-prescriber-surface text-prescriber-ink', 'not-advised': 'bg-red-surface text-red-ink',
};

export function Findings({ items, lang, warning = false }: { items: Finding[]; lang: ShellLanguage; warning?: boolean }) {
  const Icon = warning ? Info : CircleAlert;
  return <ul className="grid gap-2">
    {items.map(({ code, medicineIds }, index) => <li key={code + medicineIds.join() + index}
      className={cn('flex items-start gap-2 text-ui', !warning && 'font-medium')}>
      <Icon size={20} className={cn('mt-0.5 shrink-0', warning ? 'text-muted-ink' : 'text-amber-ink')} aria-hidden="true" />
      <span>{findingLabel(code, lang)}</span>
    </li>)}
  </ul>;
}

function Disclosure({ title, children }: { title: string; children: ReactNode }) {
  return <details className="group">
    <summary className="inline-flex min-h-tap cursor-pointer list-none items-center gap-1 rounded-control text-ui font-semibold text-brand-deep underline underline-offset-4">
      {title}<ChevronDown size={18} className="shrink-0 group-open:rotate-180" aria-hidden="true" />
    </summary>
    <div className="pt-2 pb-3">{children}</div>
  </details>;
}

const savedDose = (line: ReviewedLine) =>
  [line.id, line.kind, line.slot, JSON.stringify(line.timing), line.dose_quantity, line.prescriber_name, line.signed_at].join();

// A dose the rule left open, or one saved with a time the rule refuses, has no usable time yet.
function hasAllowedTime({ kind, slot, timing, timings, dose_unit }: ReviewedLine) {
  const beforeMeal = timing?.kind === 'before-meal';
  const complete = beforeMeal ? typeof timing.minutes === 'number' : !!slot || typeof timing?.localTime === 'string';
  return kind === 'scheduled' && dose_unit === 'prescribed-dose' && complete
    && timings.some((choice) => choice.value === (slot ?? 'fixed-clock') && choice.beforeMeal === beforeMeal);
}

function Dose({ lang, line, medicine, target }: {
  lang: ShellLanguage; line: ReviewedLine; medicine: MedicineReview; target: ApprovalInput | null;
}) {
  const copy = reviewCopy[lang];
  const [editing, setEditing] = useState(false);
  // The form starts again from each saved dose. Once the pharmacist types in it, it stays until their own save.
  const [typedOn, setTypedOn] = useState<string | null>(null);
  const close = () => { setEditing(false); setTypedOn(null); };
  const scheduled = line.kind === 'scheduled';
  const editable = !!target && line.timings.length > 0;
  const required = !hasAllowedTime(line);
  const open = editing || typedOn !== null;
  const canSign = !!target && !line.signed_by && medicine.signTogether.length === 0
    && !medicine.blockers.some(({ code }) => code === 'confirm-medicine' || code === 'missing-frequency');
  return <li className="grid gap-3 py-4 first:pt-0 last:pb-0">
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="text-body font-semibold">{timingText(line, lang)}</p>
        {scheduled && <p className="text-ui text-muted-ink">{doseText(line, lang)}</p>}
        {line.prescriber_name && <p className="break-words text-ui text-muted-ink">{copy.prescriber}: <bdi>{line.prescriber_name}</bdi></p>}
        {line.signed_by_name && <p className="mt-1 flex items-center gap-1 text-ui text-green-ink">
          <Check size={17} className="shrink-0" aria-hidden="true" />{copy.signed} <bdi>{line.signed_by_name}</bdi>
        </p>}
        {line.sent && <p className="mt-1 flex items-center gap-1 text-ui text-muted-ink">
          <Phone size={16} className="shrink-0" aria-hidden="true" />{copy.sent}
        </p>}
      </div>
      {editable && !required && <Button className={cn('shrink-0', secondary)} aria-expanded={open} onClick={open ? close : () => setEditing(true)}>
        {open ? copy.cancel : copy.change}
      </Button>}
    </div>
    {target && line.kind === 'waiting-for-prescriber' && !line.sent && <ContactedPrescriber lang={lang} target={target} line={line} />}
    {editable && (required || open) ? <div className="rounded-control bg-canvas p-4"
      onChange={() => setTypedOn(typedOn ?? savedDose(line))} onReset={close}>
      {required && <p className="mb-3 text-ui font-semibold">{line.requires_prescriber ? copy.recordDecision : copy.setDose}</p>}
      <DoseForm key={typedOn ?? savedDose(line)} lang={lang} line={line} medicine={medicine} target={target} />
    </div> : canSign && <SignDoses lang={lang} target={target} medicine={medicine} lineIds={[line.id]} />}
  </li>;
}

function Evidence({ lang, detail, medicine }: { lang: ShellLanguage; detail: ReviewDetail; medicine: MedicineReview }) {
  const copy = reviewCopy[lang];
  const rows = [
    [copy.suggested, medicine.confirmed ? null : detail.products.find(({ id }) => id === medicine.suggestedProduct)?.name],
    [copy.ingredient, medicine.activeIngredient], [copy.strength, medicine.strength],
    [copy.frequency, medicine.frequency === null ? null : formatNumber(medicine.frequency, lang)], [copy.form, medicine.form],
    [copy.enteredStrength, medicine.strengthEntered], [copy.enteredFrequency, medicine.frequencyEntered],
    [copy.source, Object.entries(copy.sources).find(([value]) => value === medicine.source)?.[1]],
  ].filter(([, value]) => value);
  const checked = medicine.checkedBy;
  return <section className="grid content-start gap-3">
    <h4 className="text-ui font-semibold text-muted-ink">{copy.evidence}</h4>
    <ReviewPhoto lang={lang} caseId={detail.id} medicine={medicine} pending={detail.photoCleanup} />
    {medicine.rejected && <p className="flex items-start gap-2 rounded-control bg-amber-surface p-3 text-ui text-amber-ink">
      <CircleAlert size={20} className="mt-0.5 shrink-0" aria-hidden="true" />{copy.rejected}
    </p>}
    <dl className="divide-y divide-line text-ui">
      {rows.map(([key, value]) => <div key={key} className="flex justify-between gap-3 py-2">
        <dt className="text-muted-ink">{key}</dt><dd className="min-w-0 break-words text-end font-medium"><bdi>{value}</bdi></dd>
      </div>)}
    </dl>
    {checked && <p className="text-ui text-muted-ink">{copy.checkedBy}
      {Object.entries(copy.evidenceKinds).filter(([kind]) => kind === checked.evidence).map(([kind, text]) => <span key={kind}> · {text}</span>)}
      {checked.note && <span className="block break-words"><bdi>{checked.note}</bdi></span>}
    </p>}
  </section>;
}

function progress(medicine: MedicineReview) {
  if (medicine.blockers.length === 0) return 'done';
  const onlyDoctor = medicine.blockers.every(({ remedy }) => remedy === 'prescriber');
  return onlyDoctor && medicine.lines.some(({ sent }) => sent) ? 'waiting' : 'todo';
}
const progressTones = {
  todo: 'bg-amber-surface text-amber-ink', waiting: 'bg-prescriber-surface text-prescriber-ink', done: 'bg-green-surface text-green-ink',
};
const progressIcons = { todo: Pill, waiting: Phone, done: Check };

export const medicineCardId = (id: string) => 'medicine-' + id;

export function MedicineCard({ lang, detail, medicine, target, open, onToggle }: {
  lang: ShellLanguage; detail: ReviewDetail; medicine: MedicineReview; target: ApprovalInput | null; open: boolean; onToggle: () => void;
}) {
  const copy = reviewCopy[lang];
  const state = detail.version ? progress(medicine) : null;
  const Icon = state ? progressIcons[state] : Pill;
  const id = medicineCardId(medicine.id);
  const [first] = medicine.lines;
  const ruleWarnings = [...new Set(medicine.lines.flatMap((line) => line.warning_template_ids))];
  const mustIdentify = medicine.canIdentify && medicine.blockers.some(({ remedy }) => remedy === 'identify');
  const identify = target && medicine.canIdentify && <IdentifyMedicine key={[medicine.productId, medicine.strength, medicine.frequency].join()}
    lang={lang} medicine={medicine} products={detail.products} target={target} />;
  const summary = [
    medicine.strength, medicine.frequency && copy.frequency + ': ' + formatNumber(medicine.frequency, lang),
    ...medicine.lines.filter(({ kind }) => kind === 'scheduled').map((line) => timingText(line, lang)),
  ].filter(Boolean);
  return <li id={id} className={cn('scroll-mt-32 rounded-panel border bg-surface', open ? 'border-brand' : 'border-line')}>
    <h3>
      <button type="button" aria-expanded={open} aria-controls={id + '-body'} onClick={onToggle}
        className="flex w-full items-center gap-3 rounded-panel p-4 text-start hover:bg-brand-soft sm:px-5">
        <span className={cn('grid size-10 shrink-0 place-items-center rounded-pill', state ? progressTones[state] : 'bg-brand-soft text-brand-deep')}>
          <Icon size={20} aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block break-words text-body font-semibold"><bdi>{medicine.name || copy.unnamed}</bdi></span>
          {summary.length > 0 && <span className="block break-words text-ui text-muted-ink">
            {summary.map((part, index) => <span key={index}>{index > 0 && ' · '}<bdi>{part}</bdi></span>)}
          </span>}
        </span>
        {state && <span className={cn(tag, 'shrink-0', progressTones[state])}>{copy[state]}</span>}
        <ChevronDown size={20} className={cn('shrink-0 text-brand', open && 'rotate-180')} aria-hidden="true" />
      </button>
    </h3>
    {open && <div id={id + '-body'} className="grid gap-6 border-t border-line p-4 sm:p-5 lg:grid-cols-5">
      <div className="lg:col-span-2">
        <Evidence lang={lang} detail={detail} medicine={medicine} />
      </div>
      <div className="grid min-w-0 content-start gap-4 lg:col-span-3">
        {medicine.blockers.length > 0 && <Findings items={medicine.blockers} lang={lang} />}
        {mustIdentify ? <section className="grid gap-3 rounded-control bg-canvas p-4">
          <h4 className="text-body font-semibold">{copy.identify}</h4>{identify}
        </section> : first && <section className="grid gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-ui font-semibold text-muted-ink">{copy.doses}</h4>
            {first.labels?.map((label) => <span key={label} className={cn(tag, labelTones[label])}>{copy.labels[label]}</span>)}
          </div>
          {ruleWarnings.length > 0 && <ul className="ms-5 list-disc text-ui text-muted-ink">
            {ruleWarnings.map((template) => <li key={template}><Message id={template} lang={lang} params={{}} /></li>)}
          </ul>}
          <ul className="divide-y divide-line">
            {medicine.lines.map((line) => <Dose key={line.id} lang={lang} line={line} medicine={medicine} target={target} />)}
          </ul>
          {target && medicine.signTogether.length > 0
            && <SignDoses lang={lang} target={target} medicine={medicine} lineIds={medicine.signTogether} />}
          {target && first.remainingDoses > 0 && first.timings.length > 0
            && <AddDose key={medicine.lines.length} lang={lang} line={first} medicine={medicine} target={target} />}
        </section>}
        {medicine.warnings.length > 0 && <section className="grid gap-2">
          <h4 className="text-ui font-semibold text-muted-ink">{copy.also}</h4>
          <Findings items={medicine.warnings} lang={lang} warning />
        </section>}
        {first && <div className="border-t border-line pt-2">
          {identify && !mustIdentify && <Disclosure title={copy.correct}>
            <p className="mb-3 text-ui text-muted-ink">{copy.correctHint}</p>{identify}
          </Disclosure>}
          {target && <Disclosure title={copy.addNote}><Note lang={lang} target={target} line={first} /></Disclosure>}
          {first.rule_id && <p className="text-caption text-muted-ink">{copy.rule} <bdi>{first.rule_id} · {first.rule_version}</bdi>
            {first.draftRule && <> · {copy.unsigned}</>}</p>}
        </div>}
      </div>
    </div>}
  </li>;
}
