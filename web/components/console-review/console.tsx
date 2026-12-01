import Link from 'next/link';
import { ArrowLeft, ArrowRight, Check, CircleAlert, ClipboardList, Clock3, ShieldAlert } from 'lucide-react';
import type { ConsoleState, QueueResponse, ReviewDetail, ReviewedLine, Staff } from '../../lib/console-review/model';
import { reviewHref } from '../../lib/console-review/routes';
import type { ShellLanguage } from '../../lib/shell/routes';
import { idfDar } from '../../lib/engine/risk';
import { cn } from '../../lib/utils';
import { Message } from '../../lib/messages';
import { signInDemoPharmacist } from '../../lib/console-review/actions';
import { DemoAccess } from '../demo-clock/demo-access';
import { StaggeredItem } from '../ui/motion';
import { arabicFactorName, issueLabel, reviewCopy } from './copy';
import { FastingSignOff, LineActions, RedFlagDraft, ReviewApproval, ReviewMessage, ReviewSignIn } from './forms';
import { ReviewPhoto } from './photo';

const panel = 'rounded-panel border border-line bg-surface p-4 sm:p-5';
const tag = 'inline-flex w-fit items-center gap-1 rounded-pill px-2 py-1 text-caption font-semibold';
const tones = {
  high: 'bg-red-surface text-red-ink', incomplete: 'bg-amber-surface text-amber-ink',
  moderate: 'bg-amber-surface text-amber-ink', low: 'bg-green-surface text-green-ink',
};
const labelTones = {
  move: 'bg-move-surface text-move-ink', adjust: 'bg-adjust-surface text-adjust-ink',
  prescriber: 'bg-prescriber-surface text-prescriber-ink', 'not-advised': 'bg-red-surface text-red-ink',
};

function RiskBadge({ lang, category }: { lang: ShellLanguage; category: ReviewDetail['category'] }) {
  const Icon = category === 'low' ? Check : category === 'high' ? ShieldAlert : CircleAlert;
  return <span className={cn(tag, tones[category])}><Icon size={15} aria-hidden="true" />{reviewCopy[lang].category[category]}</span>;
}

const number = (value: number, lang: ShellLanguage) => new Intl.NumberFormat(lang === 'ar' ? 'ar-QA-u-nu-arab' : 'en', {
  maximumSignificantDigits: 21,
}).format(value);

function Queue({ lang, queue }: { lang: ShellLanguage; queue: QueueResponse['queue'] }) {
  const copy = reviewCopy[lang];
  return (
    <section aria-labelledby="review-queue-heading" className={panel}>
      <div className="flex items-center gap-3">
        <ClipboardList size={22} className="shrink-0 text-brand" aria-hidden="true" />
        <h2 id="review-queue-heading" className="text-section font-semibold">{copy.queue}</h2>
        <span className="ms-auto rounded-pill bg-brand-soft px-3 py-1 text-ui font-semibold text-brand-deep">{number(queue.length, lang)}</span>
      </div>
      <p data-tour={queue.length === 0 ? 'case-review' : undefined} className="mt-2 text-ui text-muted-ink">{copy.queueHint}</p>
      {queue.length === 0 ? <p className="mt-4 border-t border-line pt-4 text-ui"><Message id="review.empty" lang={lang} params={{}} /></p>
        : <ul className="mt-4 divide-y divide-line border-t border-line">
          {queue.map((item, index) => <StaggeredItem key={item.id} index={index}>
            <Link href={reviewHref(lang, item.id)} data-tour={index === 0 ? 'case-review' : undefined} prefetch={false}
              className="flex min-h-tap items-center gap-3 rounded-control px-2 py-4 hover:bg-brand-soft active:bg-brand-soft">
              <div className="min-w-0 flex-1">
                <span className="block break-words text-body font-semibold"><bdi>{item.name}</bdi></span>
                <span className="mt-2 flex flex-wrap gap-2">
                  <RiskBadge lang={lang} category={item.category} />
                  {item.redFlags.length > 0 && <span className={cn(tag, tones.high)}><ShieldAlert size={15} aria-hidden="true" />{copy.flags}</span>}
                  {item.unconfirmed && <span className={cn(tag, 'bg-unscheduled-surface text-unscheduled-ink')}><CircleAlert size={15} aria-hidden="true" />{copy.unconfirmed}</span>}
                  {item.status !== 'review' && item.status !== 'draft' && <span className={cn(tag, tones.incomplete)}>
                    <CircleAlert size={15} aria-hidden="true" />{copy.photoPending}</span>}
                  {item.fake && <span className={cn(tag, 'bg-fake-surface text-fake-ink')}>{copy.demo}</span>}
                </span>
              </div>
              <ArrowRight size={20} className="directional-icon shrink-0 text-brand" aria-hidden="true" />
            </Link>
          </StaggeredItem>)}
        </ul>}
    </section>
  );
}

function Risk({ lang, detail }: { lang: ShellLanguage; detail: ReviewDetail }) {
  const copy = reviewCopy[lang];
  return (
    <div className="grid content-start gap-3">
      <h3 id="review-risk-heading" className="text-section font-semibold">{copy.risk}</h3>
      <div className="flex flex-wrap items-center gap-3">
        <RiskBadge lang={lang} category={detail.category} />
        {detail.score !== null && <span className="text-ui text-muted-ink">{copy.score} <strong className="tabular-nums text-ink">{number(detail.score, lang)}</strong></span>}
      </div>
      {(detail.category === 'high' || detail.category === 'incomplete' || detail.redFlags.length > 0) && <p className="text-ui font-medium">
        <Message id="plan.fasting-not-advised" lang={lang} params={{}} />
      </p>}
      {detail.riskReason && <p className="break-words text-ui text-muted-ink">{detail.riskReason}</p>}
      {detail.redFlags.length > 0 && <div className="rounded-control bg-red-surface p-3 text-ui text-red-ink">
        <p className="flex items-center gap-2 font-semibold"><ShieldAlert size={18} aria-hidden="true" />{copy.flags}</p>
        <ul className="ms-5 mt-1 list-disc">{detail.redFlags.map((flag) => <li key={flag}>{flag.replaceAll('-', ' ')}</li>)}</ul>
      </div>}
      <details className="border-t border-line pt-2">
        <summary className="cursor-pointer rounded-control py-2 text-ui font-semibold text-brand-deep">{copy.riskFactors}</summary>
        {detail.factors.length === 0 ? <p className="text-ui text-muted-ink">{copy.noFactors}</p> : <dl className="divide-y divide-line">
          {detail.factors.map((factor) => <div key={factor.id} className="flex items-center justify-between gap-3 py-2 text-ui">
            <dt>{(lang === 'ar' && arabicFactorName(factor.id)) || idfDar.elements.find(({ id }) => id === factor.id)?.name || factor.id}</dt>
            <dd className="tabular-nums">{number(factor.points, lang)}</dd>
          </div>)}
        </dl>}
      </details>
    </div>
  );
}

function Medicines({ lang, detail }: { lang: ShellLanguage; detail: ReviewDetail }) {
  const copy = reviewCopy[lang];
  return (
    <section aria-labelledby="review-medicines-heading" id="review-medicines" className={panel}>
      <h3 id="review-medicines-heading" className="text-section font-semibold">{copy.medicines}</h3>
      {detail.medicines.length === 0 ? <p className="mt-3 text-ui text-muted-ink">{copy.noMedicines}</p> : <ul className="mt-3 divide-y divide-line">
        {detail.medicines.map((medicine) => {
          const rows = [
            [copy.ingredient, medicine.activeIngredient], [copy.strength, medicine.strength], [copy.form, medicine.form],
            [copy.frequency, medicine.frequency == null ? null : number(medicine.frequency, lang)],
            [copy.enteredStrength, medicine.strengthEntered], [copy.enteredFrequency, medicine.frequencyEntered],
          ];
          return <li key={medicine.id} className="py-4 first:pt-0 last:pb-0">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <h4 className="break-words text-body font-semibold"><bdi>{medicine.name}</bdi></h4>
              <span className={cn(tag, medicine.confirmed ? 'bg-green-surface text-green-ink' : 'bg-unscheduled-surface text-unscheduled-ink')}>
                {medicine.confirmed ? <Check size={15} aria-hidden="true" /> : <CircleAlert size={15} aria-hidden="true" />}
                {medicine.confirmed ? copy.confirmed : copy.unconfirmed}
              </span>
            </div>
            <div className="grid items-start gap-3 sm:grid-cols-2">
              <ReviewPhoto lang={lang} caseId={detail.id} medicine={medicine} pending={detail.photoCleanup} />
              <dl className="text-ui">
                {rows.map(([key, value]) => <div key={key} className="flex justify-between gap-2 py-1">
                  <dt className="text-muted-ink">{key}</dt><dd className="min-w-0 break-words text-end font-medium"><bdi>{value ?? copy.missing}</bdi></dd>
                </div>)}
                {medicine.source && <div className="flex justify-between gap-2 py-1"><dt className="text-muted-ink">{copy.source}</dt>
                  <dd>{Object.entries(copy.sources).find(([value]) => value === medicine.source)?.[1] ?? copy.missing}</dd>
                </div>}
              </dl>
            </div>
          </li>;
        })}
      </ul>}
    </section>
  );
}

function lineValue(line: ReviewedLine | ReviewDetail['edits'][number]['new_value'], lang: ShellLanguage) {
  const copy = reviewCopy[lang];
  if (line.kind !== 'scheduled') {
    return line.kind === 'unscheduled' ? copy.unscheduled : line.kind === 'waiting-for-prescriber' ? copy.waiting : copy.waitingPharmacist;
  }
  const slot = line.slot ? copy.slots[line.slot]
    : line.timing?.kind === 'fixed-clock' && typeof line.timing.localTime === 'string' ? line.timing.localTime : copy.missing;
  const timing = line.timing?.kind === 'before-meal' && typeof line.timing.minutes === 'number'
    ? copy.beforeMeal + ' ' + number(line.timing.minutes, lang) : slot;
  const quantity = line.dose_quantity == null ? copy.missing : number(line.dose_quantity, lang);
  const dose = quantity + (line.dose_unit === 'prescribed-dose' ? ' ' + copy.unit : '');
  return timing + ' · ' + dose + (line.prescriber_name ? ' · ' + line.prescriber_name : '');
}

function CaseReview({ lang, detail, staff }: { lang: ShellLanguage; detail: ReviewDetail; staff: Staff }) {
  const copy = reviewCopy[lang];
  const caseTarget = { caseId: detail.id, actor: staff.id, revision: detail.revision };
  const target = detail.version ? { ...caseTarget, versionId: detail.version.id } : null;
  const draft = detail.version?.status === 'draft';
  const flagReview = detail.redFlagReview;
  const blocking = detail.issues.filter(({ severity }) => severity === 'block');
  const sections = [
    ['summary', false],
    ['checks', draft && (!!detail.newerRedFlagCase || detail.missingContext || detail.needsFastingSignOff || blocking.length > 0)],
    ['medicines', draft && detail.medicines.some(({ confirmed }) => !confirmed)],
    ['plan', draft && (!detail.lines.length || blocking.some(({ medicineIds }) => !!medicineIds?.length))],
    ['decision', draft && !detail.approvable],
  ] as const;
  return (
    <div className="grid gap-4">
      <Link href={reviewHref(lang)} className="inline-flex min-h-tap items-center gap-2 justify-self-start rounded-control text-ui font-semibold text-brand-deep">
        <ArrowLeft size={19} className="directional-icon shrink-0" aria-hidden="true" />{copy.back}
      </Link>
      <nav aria-label={copy.case}>
        <ol className="flex flex-wrap gap-2">
          {sections.map(([section, blocked], index) => <li key={section}>
            <a href={'#review-' + section} className={cn('inline-flex min-h-tap items-center gap-2 rounded-control border border-line px-3 text-ui font-semibold hover:bg-brand-soft',
              blocked ? 'bg-amber-surface text-amber-ink' : 'bg-surface text-brand-deep')}>
              <span className="octagon grid size-6 place-items-center bg-brand-deep text-caption tabular-nums text-paper">{number(index + 1, lang)}</span>
              {copy.sections[section]}
              {blocked && <><CircleAlert size={16} aria-hidden="true" /><span className="sr-only">{copy.blocked}</span></>}
            </a>
          </li>)}
        </ol>
      </nav>
      <section id="review-summary" aria-labelledby="review-patient-heading" className={cn(panel, 'grid gap-3')}>
        <div className="flex flex-wrap items-center gap-3">
          <h2 id="review-patient-heading" data-tour="case-review" className="break-words text-title font-bold"><bdi>{detail.patientName}</bdi></h2>
          {detail.fake && <span className={cn(tag, 'bg-fake-surface text-fake-ink')}>{copy.demo}</span>}
        </div>
        <Risk lang={lang} detail={detail} />
      </section>
      <section aria-labelledby="review-checks-heading" id="review-checks" className={cn(panel, 'grid gap-3')}>
        <h3 id="review-checks-heading" className="flex items-center gap-2 text-section font-semibold"><Clock3 size={21} className="text-brand" aria-hidden="true" />{copy.checks}</h3>
        {draft && target ? <>
          {detail.newerRedFlagCase && <p role="alert" className="text-ui text-red-ink">{copy.newerRedFlags}{' '}
            <Link href={reviewHref(lang, detail.newerRedFlagCase)} className="font-semibold underline underline-offset-4">{copy.openNewerCase}</Link>
          </p>}
          {detail.missingContext && <p className="text-ui text-muted-ink">{copy.unavailableCheck}</p>}
          {detail.needsFastingSignOff && <FastingSignOff lang={lang} target={target} />}
          {detail.approvable && <p className="text-ui font-semibold text-green-ink">{copy.noBlocks}</p>}
          {detail.issues.length > 0 && <ul className="grid gap-2">
            {[...detail.issues].sort((a, b) => Number(b.severity === 'block') - Number(a.severity === 'block')).map((issue, index) => {
              const names = issue.medicineIds?.map((id) => detail.medicines.find((medicine) => medicine.id === id)?.name).filter(Boolean);
              return <li key={issue.code + index} className="flex items-start gap-2 text-ui">
                <CircleAlert size={18} className={cn('mt-1 shrink-0', issue.severity === 'block' ? 'text-red-ink' : 'text-amber-ink')} aria-hidden="true" />
                <span><strong>{issue.severity === 'block' ? copy.blocked : copy.warning}</strong> · {issueLabel(issue.code, lang)}
                  {names?.length ? <> <bdi className="font-medium">{names.join(' · ')}</bdi></> : null}</span>
              </li>;
            })}
          </ul>}
        </> : <p className="text-ui text-muted-ink">{target ? copy.checksOnApproved : copy.checksOnDraft}</p>}
      </section>
      <Medicines lang={lang} detail={detail} />
      <section aria-labelledby="review-plan-heading" id="review-plan" className={panel}>
        <h3 id="review-plan-heading" className="text-section font-semibold">{!target || draft ? copy.plan : copy.approved}</h3>
        {target ? <div className="mt-3 grid gap-4 lg:grid-cols-2">
          {detail.lines.map((line) => <article key={line.id} className="grid content-start gap-2 rounded-control border border-line p-3">
            <h4 className="text-body font-semibold"><bdi>{detail.medicines.find(({ id }) => id === line.medicine_id)?.name ?? copy.missing}</bdi></h4>
            <p className="break-words text-ui text-muted-ink">{line.sent ? copy.sent : lineValue(line, lang)}</p>
            {line.labels && <div className="flex flex-wrap gap-1">{line.labels.map((label) => <span key={label} className={cn(tag, labelTones[label])}>
              <ClipboardList size={14} aria-hidden="true" />{copy.labels[label]}
            </span>)}</div>}
            {line.rule_id && <details className="text-ui text-muted-ink">
              <summary className="min-h-tap cursor-pointer py-3 font-semibold text-brand-deep">{copy.rule}</summary>
              <p className="break-words"><bdi>{line.rule_id} · {line.rule_version}</bdi></p>
            </details>}
            {line.draftRule && <p className="flex items-center gap-2 text-ui font-medium text-amber-ink"><CircleAlert size={16} className="shrink-0" aria-hidden="true" />{copy.unsigned}</p>}
            {line.warning_template_ids.length > 0 && <ul className="ms-5 list-disc text-ui text-muted-ink">
              {line.warning_template_ids.map((id) => <li key={id}><Message id={id} lang={lang} params={{}} /></li>)}
            </ul>}
            {draft && <LineActions lang={lang} line={line} target={target} />}
          </article>)}
        </div> : <p className="mt-2 text-ui text-muted-ink">{copy.linesOnDraft}</p>}
      </section>
      {target && <details className={panel}>
        <summary className="cursor-pointer text-section font-semibold">{copy.audit} · {number(detail.edits.length, lang)}</summary>
        {detail.edits.length === 0 ? <p className="mt-2 text-ui text-muted-ink">{copy.noChanges}</p> : <ul className="mt-3 divide-y divide-line">
          {detail.edits.map((edit) => <li key={edit.id} className="grid gap-1 py-3 text-ui">
            <p className="font-semibold"><bdi>{detail.medicines.find(({ id }) => id === edit.new_value.medicine_id)?.name ?? copy.missing}</bdi></p>
            <p className="break-words">{copy.before} · {lineValue(edit.previous_value, lang)}</p>
            <p className="break-words">{copy.after} · {lineValue(edit.new_value, lang)}</p>
            {edit.previous_value.medicine_fields && edit.new_value.medicine_fields && <dl className="grid gap-1">
              <div><dt className="inline font-medium">{copy.strength} </dt><dd className="inline"><bdi>{edit.previous_value.medicine_fields.strength ?? copy.missing}</bdi>
                {' · '}<bdi>{edit.new_value.medicine_fields.strength ?? copy.missing}</bdi></dd></div>
              <div><dt className="inline font-medium">{copy.frequency} </dt><dd className="inline">{edit.previous_value.medicine_fields.frequency ?? copy.missing}
                {' · '}{edit.new_value.medicine_fields.frequency ?? copy.missing}</dd></div>
            </dl>}
            {edit.note && <p className="whitespace-pre-wrap break-words text-muted-ink">{edit.note === 'Sent to prescriber' ? copy.sent : edit.note}</p>}
          </li>)}
        </ul>}
      </details>}
      <section aria-labelledby="review-approve-heading" id="review-decision" className={cn(panel, 'grid gap-3')}>
        <h3 id="review-approve-heading" className="text-section font-semibold">{copy.sections.decision}</h3>
        {flagReview && <p className="text-ui">{copy.flagsReviewed}{' '}<bdi>{flagReview.pharmacistName}</bdi>
          {' · '}{copy.licence} <bdi>{flagReview.licence}</bdi>{' · '}
          <time dateTime={flagReview.reviewedAt} dir="ltr">{flagReview.reviewedAt}</time>
        </p>}
        {target && draft ? <>
          <p className="text-ui"><bdi>{staff.name}</bdi> · {copy.licence} <bdi>{staff.licence}</bdi></p>
          {!detail.approvable && <p className="text-ui text-muted-ink">{copy.needsReview}{' '}
            <a href="#review-checks-heading" className="font-semibold text-brand-deep underline underline-offset-4">{copy.checks}</a></p>}
          <ReviewApproval lang={lang} target={target} disabled={!detail.approvable} cleanup={false} />
        </> : target && detail.version ? <>
          <p className="flex items-center gap-2 font-semibold text-green-ink"><Check size={20} aria-hidden="true" />{copy.approved}</p>
          <p className="text-ui"><bdi>{detail.version.pharmacist_name}</bdi> · {copy.licence} <bdi>{detail.version.licence_number}</bdi></p>
          {detail.photoCleanup && <><ReviewMessage id="review.cleanupPending" lang={lang} /><ReviewApproval lang={lang} target={target} cleanup /></>}
        </> : <>
          <p className="text-ui text-muted-ink">{copy.noDraft}</p>
          {detail.canStartRedFlagDraft && <>
            <p className="text-ui"><bdi>{staff.name}</bdi> · {copy.licence} <bdi>{staff.licence}</bdi></p>
            <RedFlagDraft lang={lang} target={caseTarget} />
          </>}
        </>}
      </section>
    </div>
  );
}

export function ReviewConsole({ lang, state, caseRequested, demoEnabled }: {
  lang: ShellLanguage; state: ConsoleState; caseRequested: boolean; demoEnabled: boolean;
}) {
  if (state.kind === 'unavailable') return <ReviewMessage id="review.unavailable" lang={lang} />;
  if (state.kind === 'forbidden' || state.kind === 'sign-in') return <div className="grid gap-3">
    {state.kind === 'forbidden' && <ReviewMessage id="review.forbidden" lang={lang} />}
    <ReviewSignIn lang={lang} />
    {demoEnabled && <DemoAccess lang={lang} signInAction={signInDemoPharmacist.bind(null, lang)} />}
  </div>;
  if (state.kind !== 'ready') return null;
  if (state.detail) return <CaseReview lang={lang} detail={state.detail} staff={state.staff} />;
  return <div className="grid gap-3">
    {caseRequested && <ReviewMessage id="review.caseMissing" lang={lang} />}
    <Queue lang={lang} queue={state.queue} />
  </div>;
}
