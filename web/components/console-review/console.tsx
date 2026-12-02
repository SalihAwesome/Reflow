import Link from 'next/link';
import {
  ArrowLeft, ArrowRight, ArrowRightLeft, Check, CircleAlert, CircleCheck, ClipboardList, FileClock, History,
  Hourglass, ListChecks, ScrollText, Send, ShieldAlert, SlidersHorizontal, Stethoscope, UserRoundCheck,
} from 'lucide-react';
import type { ApprovalInput, ConsoleState, QueueResponse, ReviewDetail, ReviewedLine, Staff } from '../../lib/console-review/model';
import { reviewHref } from '../../lib/console-review/routes';
import type { ShellLanguage } from '../../lib/shell/routes';
import { idfDar } from '../../lib/engine/risk';
import { cn } from '../../lib/utils';
import { Message } from '../../lib/messages';
import { signInDemoPharmacist } from '../../lib/console-review/actions';
import { DemoAccess } from '../demo-clock/demo-access';
import { StaggeredItem } from '../ui/motion';
import { arabicFactorName, issueLabel, reviewCopy } from './copy';
import {
  DisclosureChevron, FastingSignOff, LineActions, RedFlagDraft, ReviewApproval, ReviewMessage, ReviewSignIn,
} from './forms';
import { ReviewPhoto } from './photo';

const panel = 'overflow-clip rounded-panel border border-line bg-surface';
const panelHeading = 'flex items-center gap-2 border-b border-line px-4 py-3 text-section font-semibold sm:px-5';
const headerCell = 'px-3 py-2 text-caption font-semibold text-muted-ink sm:px-4';
const tag = 'inline-flex w-fit items-center gap-1 rounded-pill px-2 py-0.5 text-caption font-semibold';
const textLink = 'font-semibold text-brand underline underline-offset-4 hover:no-underline';
const tones = {
  high: 'bg-red-surface text-red-ink', incomplete: 'bg-amber-surface text-amber-ink',
  moderate: 'bg-amber-surface text-amber-ink', low: 'bg-green-surface text-green-ink',
};
const labelChips = {
  move: { Icon: ArrowRightLeft, tone: 'bg-move-surface text-move-ink' },
  adjust: { Icon: SlidersHorizontal, tone: 'bg-adjust-surface text-adjust-ink' },
  prescriber: { Icon: Stethoscope, tone: 'bg-prescriber-surface text-prescriber-ink' },
  'not-advised': { Icon: ShieldAlert, tone: 'bg-red-surface text-red-ink' },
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
      <div className="flex items-center gap-3 px-4 pt-4 sm:px-5">
        <ClipboardList size={22} className="shrink-0 text-brand" aria-hidden="true" />
        <h2 id="review-queue-heading" className="text-section font-semibold">{copy.queue}</h2>
        <span className="board-figures ms-auto grid min-w-9 place-items-center rounded-pill bg-brand-soft px-3 py-0.5 text-ui font-semibold text-ink">
          {number(queue.length, lang)}
        </span>
      </div>
      <p data-tour={queue.length === 0 ? 'case-review' : undefined} className="px-4 pb-4 pt-1 text-ui text-muted-ink sm:px-5">{copy.queueHint}</p>
      {queue.length === 0 ? <p className="flex items-center gap-3 border-t border-line px-4 py-8 text-ui text-muted-ink sm:px-5">
        <CircleCheck size={22} strokeWidth={1.75} className="shrink-0 text-green-ink" aria-hidden="true" />
        <Message id="review.empty" lang={lang} params={{}} />
      </p> : <>
        <p aria-hidden="true" className="hidden justify-end border-t border-line bg-canvas py-2 pe-14 text-caption font-semibold text-muted-ink sm:flex">
          {copy.score}
        </p>
        <ul className="divide-y divide-line border-t border-line">
          {queue.map((item, index) => <StaggeredItem key={item.id} index={index}>
            <Link href={reviewHref(lang, item.id)} data-tour={index === 0 ? 'case-review' : undefined} prefetch={false}
              className="group flex min-h-tap items-center gap-4 px-4 py-3 hover:bg-brand-soft active:bg-brand-soft sm:px-5">
              <div className="min-w-0 flex-1">
                <span className="block break-words text-body font-semibold group-hover:underline group-hover:underline-offset-4"><bdi>{item.name}</bdi></span>
                <span className="mt-1 flex flex-wrap gap-1.5">
                  <RiskBadge lang={lang} category={item.category} />
                  {item.redFlags.length > 0 && <span className={cn(tag, tones.high)}><ShieldAlert size={15} aria-hidden="true" />{copy.flags}</span>}
                  {item.unconfirmed && <span className={cn(tag, 'bg-unscheduled-surface text-unscheduled-ink')}><CircleAlert size={15} aria-hidden="true" />{copy.unconfirmed}</span>}
                  {item.status !== 'review' && item.status !== 'draft' && <span className={cn(tag, tones.incomplete)}>
                    <CircleAlert size={15} aria-hidden="true" />{copy.photoPending}</span>}
                  {item.fake && <span className={cn(tag, 'bg-fake-surface text-fake-ink')}>{copy.demo}</span>}
                </span>
              </div>
              <span className="shrink-0 text-end">
                <span className="sr-only">{copy.score} </span>
                {item.score === null
                  ? <span className="text-caption text-muted-ink">{copy.missing}</span>
                  : <span className="board-figures text-time font-semibold">{number(item.score, lang)}</span>}
              </span>
              <ArrowRight size={20} className="directional-icon shrink-0 text-brand" aria-hidden="true" />
            </Link>
          </StaggeredItem>)}
        </ul>
      </>}
    </section>
  );
}

function Risk({ lang, detail }: { lang: ShellLanguage; detail: ReviewDetail }) {
  const copy = reviewCopy[lang];
  const notAdvised = detail.category === 'high' || detail.category === 'incomplete' || detail.redFlags.length > 0;
  return (
    <div className="grid divide-y divide-line border-t border-line md:grid-cols-3 md:divide-x md:divide-y-0">
      <div className="grid content-start gap-1 px-4 py-4 sm:px-5">
        <h3 id="review-risk-heading" className="text-body font-semibold">{copy.risk}</h3>
        <p className="flex items-baseline justify-between gap-3 text-ui text-muted-ink">
          {copy.score}
          {detail.score === null ? <span>{copy.missing}</span>
            : <strong className="board-figures text-time font-semibold text-ink">{number(detail.score, lang)}</strong>}
        </p>
      </div>
      <div className="grid content-start gap-3 px-4 py-4 sm:px-5 md:col-span-2">
        {notAdvised && <p className="flex items-start gap-2 text-ui font-semibold text-red-ink">
          <ShieldAlert size={20} aria-hidden="true" className="mt-0.5 shrink-0" />
          <Message id="plan.fasting-not-advised" lang={lang} params={{}} />
        </p>}
        {detail.riskReason && <p dir="auto" className="break-words text-start text-ui text-muted-ink">{detail.riskReason}</p>}
        {detail.redFlags.length > 0 && <div className="rounded-control bg-red-surface px-3 py-2 text-ui text-red-ink">
          <p className="flex items-center gap-2 font-semibold"><ShieldAlert size={18} aria-hidden="true" />{copy.flags}</p>
          <ul className="ms-7 mt-1 list-disc">{detail.redFlags.map((flag) => <li key={flag}><bdi>{flag.replaceAll('-', ' ')}</bdi></li>)}</ul>
        </div>}
        <details className="group">
          <summary className="inline-flex min-h-10 cursor-pointer list-none items-center gap-2 rounded-control text-ui font-semibold text-brand hover:underline hover:underline-offset-4">
            {copy.riskFactors}<DisclosureChevron />
          </summary>
          {detail.factors.length === 0 ? <p className="pt-1 text-ui text-muted-ink">{copy.noFactors}</p>
            : <dl className="mt-1 divide-y divide-line border-y border-line">
              {detail.factors.map((factor) => <div key={factor.id} className="flex items-baseline justify-between gap-3 py-2 text-ui">
                <dt>{(lang === 'ar' && arabicFactorName(factor.id)) || idfDar.elements.find(({ id }) => id === factor.id)?.name || factor.id}</dt>
                <dd className="board-figures shrink-0 font-semibold">{number(factor.points, lang)}</dd>
              </div>)}
            </dl>}
        </details>
      </div>
    </div>
  );
}

function Medicines({ lang, detail }: { lang: ShellLanguage; detail: ReviewDetail }) {
  const copy = reviewCopy[lang];
  return (
    <section aria-labelledby="review-medicines-heading" id="review-medicines" className={panel}>
      <h3 id="review-medicines-heading" className={panelHeading}>{copy.medicines}</h3>
      {detail.medicines.length === 0 ? <p className="px-4 py-6 text-ui text-muted-ink sm:px-5">{copy.noMedicines}</p> : <ul className="divide-y divide-line">
        {detail.medicines.map((medicine) => {
          const rows = [
            [copy.ingredient, medicine.activeIngredient], [copy.strength, medicine.strength], [copy.form, medicine.form],
            [copy.frequency, medicine.frequency == null ? null : number(medicine.frequency, lang)],
            [copy.enteredStrength, medicine.strengthEntered], [copy.enteredFrequency, medicine.frequencyEntered],
          ];
          return <li key={medicine.id} className="grid gap-4 px-4 py-4 sm:grid-cols-3 sm:px-5 lg:grid-cols-4">
            <ReviewPhoto lang={lang} caseId={detail.id} medicine={medicine} pending={detail.photoCleanup} />
            <div className="min-w-0 sm:col-span-2 lg:col-span-3">
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="break-words text-body font-semibold"><bdi>{medicine.name}</bdi></h4>
                <span className={cn(tag, medicine.confirmed ? 'bg-green-surface text-green-ink' : 'bg-unscheduled-surface text-unscheduled-ink')}>
                  {medicine.confirmed ? <Check size={15} aria-hidden="true" /> : <CircleAlert size={15} aria-hidden="true" />}
                  {medicine.confirmed ? copy.confirmed : copy.unconfirmed}
                </span>
              </div>
              <dl className="mt-2 grid gap-x-6 gap-y-2 text-ui sm:grid-cols-2 lg:grid-cols-3">
                {rows.map(([key, value]) => <div key={key} className="min-w-0">
                  <dt className="text-caption text-muted-ink">{key}</dt>
                  <dd className={cn('break-words font-semibold', value == null && 'font-normal text-muted-ink')}><bdi>{value ?? copy.missing}</bdi></dd>
                </div>)}
                {medicine.source && <div className="min-w-0"><dt className="text-caption text-muted-ink">{copy.source}</dt>
                  <dd className="font-semibold">{Object.entries(copy.sources).find(([value]) => value === medicine.source)?.[1] ?? copy.missing}</dd>
                </div>}
              </dl>
            </div>
          </li>;
        })}
      </ul>}
    </section>
  );
}

type LineValue = ReviewedLine | ReviewDetail['edits'][number]['new_value'];

function lineTiming(line: LineValue, lang: ShellLanguage) {
  const copy = reviewCopy[lang];
  const slot = line.slot ? copy.slots[line.slot]
    : line.timing?.kind === 'fixed-clock' && typeof line.timing.localTime === 'string' ? line.timing.localTime : copy.missing;
  return line.timing?.kind === 'before-meal' && typeof line.timing.minutes === 'number'
    ? copy.beforeMeal + ' ' + number(line.timing.minutes, lang) : slot;
}

function lineDose(line: LineValue, lang: ShellLanguage) {
  const copy = reviewCopy[lang];
  const quantity = line.dose_quantity == null ? copy.missing : number(line.dose_quantity, lang);
  const dose = quantity + (line.dose_unit === 'prescribed-dose' ? ' ' + copy.unit : '');
  return dose + (line.prescriber_name ? ' · ' + line.prescriber_name : '');
}

function lineValue(line: LineValue, lang: ShellLanguage) {
  const copy = reviewCopy[lang];
  if (line.kind !== 'scheduled') {
    return line.kind === 'unscheduled' ? copy.unscheduled : line.kind === 'waiting-for-prescriber' ? copy.waiting : copy.waitingPharmacist;
  }
  return lineTiming(line, lang) + ' · ' + lineDose(line, lang);
}

function LineState({ lang, line }: { lang: ShellLanguage; line: ReviewedLine }) {
  const copy = reviewCopy[lang];
  const kind = line.kind === 'unscheduled' ? { Icon: CircleAlert, tone: 'bg-unscheduled-surface text-unscheduled-ink', text: copy.unscheduled }
    : line.kind === 'waiting-for-prescriber' ? line.sent
      ? { Icon: Send, tone: 'bg-prescriber-surface text-prescriber-ink', text: copy.sent, flip: true }
      : { Icon: Hourglass, tone: 'bg-prescriber-surface text-prescriber-ink', text: copy.waiting }
      : line.kind === 'waiting-for-pharmacist' ? { Icon: Hourglass, tone: 'bg-unscheduled-surface text-unscheduled-ink', text: copy.waitingPharmacist }
        : null;
  if (!kind && !line.labels?.length) return null;
  return <div className="flex flex-wrap gap-1.5">
    {kind && <span className={cn(tag, kind.tone)}><kind.Icon size={15} aria-hidden="true" className={'flip' in kind ? 'directional-icon' : undefined} />{kind.text}</span>}
    {line.labels?.map((label) => {
      const { Icon, tone } = labelChips[label];
      return <span key={label} className={cn(tag, tone)}><Icon size={15} aria-hidden="true" />{copy.labels[label]}</span>;
    })}
  </div>;
}

function LineTime({ lang, line }: { lang: ShellLanguage; line: ReviewedLine }) {
  const copy = reviewCopy[lang];
  if (line.kind !== 'scheduled') return null;
  const clock = line.timing?.kind === 'fixed-clock' && typeof line.timing.localTime === 'string' ? line.timing.localTime : null;
  const beforeMeal = line.timing?.kind === 'before-meal' && typeof line.timing.minutes === 'number' ? line.timing.minutes : null;
  if (clock) return <time dir="ltr" className="board-figures text-time font-semibold">{clock}</time>;
  if (!line.slot) return <span className="text-ui text-muted-ink">{line.timing?.kind === 'before-meal' ? lineTiming(line, lang) : copy.missing}</span>;
  return <>
    <span className="board-figures block text-section font-semibold">{copy.slots[line.slot]}</span>
    {beforeMeal !== null && <span className="block text-caption text-muted-ink">
      {copy.beforeMeal} <span className="board-figures font-semibold text-ink">{number(beforeMeal, lang)}</span>
    </span>}
  </>;
}

function PlanLines({ lang, detail, target, draft }: {
  lang: ShellLanguage; detail: ReviewDetail; target: ApprovalInput; draft: boolean;
}) {
  const copy = reviewCopy[lang];
  if (!detail.lines.length) return null;
  return <table className="w-full border-collapse text-start text-ui">
      <thead className="bg-canvas">
        <tr>
          <th scope="col" className={cn(headerCell, 'text-start sm:ps-5')}>{copy.sections.medicines}</th>
          <th scope="col" className={cn(headerCell, 'text-start')}>{copy.rule}</th>
          <th scope="col" className={cn(headerCell, 'text-end sm:pe-5')}>{copy.timing}</th>
        </tr>
      </thead>
      {detail.lines.map((line) => {
        const medicine = detail.medicines.find(({ id }) => id === line.medicine_id);
        return <tbody key={line.id} className="border-t border-line">
          <tr className="align-top">
            <td className="px-3 py-3 sm:px-4 sm:ps-5">
              <div className="flex items-start gap-3">
                {medicine && <span className="hidden sm:block">
                  <ReviewPhoto lang={lang} caseId={detail.id} medicine={medicine} pending={detail.photoCleanup} thumbnail />
                </span>}
                <div className="min-w-0">
                  <h4 className="break-words text-body font-semibold"><bdi>{medicine?.name ?? copy.missing}</bdi></h4>
                  {line.kind === 'scheduled' && !line.sent && <p className="break-words text-ui text-muted-ink">{lineDose(line, lang)}</p>}
                  {line.warning_template_ids.length > 0 && <ul className="mt-1 grid gap-1 text-ui text-amber-ink">
                    {line.warning_template_ids.map((id) => <li key={id} className="flex items-start gap-1.5">
                      <CircleAlert size={16} aria-hidden="true" className="mt-1 shrink-0" />
                      <span><Message id={id} lang={lang} params={{}} /></span>
                    </li>)}
                  </ul>}
                </div>
              </div>
            </td>
            <td className="px-3 py-3 sm:px-4">
              <div className="grid justify-items-start gap-1.5">
                <LineState lang={lang} line={line} />
                {line.signed_by_name && <p className="flex items-center gap-1.5 text-caption text-muted-ink">
                  <UserRoundCheck size={16} aria-hidden="true" className="shrink-0 text-green-ink" /><bdi className="font-semibold text-ink">{line.signed_by_name}</bdi>
                </p>}
                {line.draftRule && <p className="flex items-center gap-1.5 text-caption font-semibold text-amber-ink">
                  <CircleAlert size={16} className="shrink-0" aria-hidden="true" />{copy.unsigned}
                </p>}
                {line.rule_id && <details className="group text-caption text-muted-ink">
                  <summary className="inline-flex min-h-10 cursor-pointer list-none items-center gap-1.5 rounded-control font-semibold text-brand hover:underline hover:underline-offset-4">
                    <ScrollText size={16} aria-hidden="true" className="shrink-0" />{copy.rule}<DisclosureChevron />
                  </summary>
                  <p className="break-words"><bdi>{line.rule_id} · {line.rule_version}</bdi></p>
                </details>}
              </div>
            </td>
            <td className="px-3 py-3 text-end sm:px-4 sm:pe-5">
              <LineTime lang={lang} line={line} />
            </td>
          </tr>
          {draft && <tr>
            <td colSpan={3} className="px-3 pb-4 sm:px-5">
              <LineActions lang={lang} line={line} target={target} />
            </td>
          </tr>}
        </tbody>;
      })}
    </table>;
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
  const checkNotes = draft && target && (detail.newerRedFlagCase || detail.missingContext || detail.needsFastingSignOff || detail.approvable);
  const signer = (name: string | null, licence: string | null) => <p className="flex flex-wrap items-center gap-x-2 text-ui text-muted-ink">
    <UserRoundCheck size={18} aria-hidden="true" className="shrink-0" />
    <bdi className="font-semibold text-ink">{name}</bdi><span aria-hidden="true">·</span>{copy.licence} <bdi>{licence}</bdi>
  </p>;
  return (
    <div className="grid gap-4">
      <div className="grid gap-2">
        <Link href={reviewHref(lang)} className="inline-flex min-h-tap items-center gap-2 justify-self-start rounded-control text-ui font-semibold text-brand hover:underline hover:underline-offset-4">
          <ArrowLeft size={19} className="directional-icon shrink-0" aria-hidden="true" />{copy.back}
        </Link>
        <nav aria-label={copy.case}>
          <ol className="flex flex-wrap gap-2">
            {sections.map(([section, blocked], index) => <li key={section}>
              <a href={'#review-' + section} className={cn('press-feedback inline-flex min-h-tap items-center gap-2 rounded-control border ps-1.5 pe-3 text-ui font-semibold',
                blocked ? 'border-amber-ink/30 bg-amber-surface text-amber-ink hover:border-amber-ink' : 'border-line bg-surface text-ink hover:border-brand hover:bg-brand-soft')}>
                <span className={cn('board-figures grid size-8 place-items-center rounded-control text-ui',
                  blocked ? 'bg-paper/70' : 'bg-canvas')}>{number(index + 1, lang)}</span>
                {copy.sections[section]}
                {blocked && <><CircleAlert size={16} aria-hidden="true" /><span className="sr-only">{copy.blocked}</span></>}
              </a>
            </li>)}
          </ol>
        </nav>
      </div>
      <section id="review-summary" aria-labelledby="review-patient-heading" className={panel}>
        <div className="grid gap-2 px-4 py-4 sm:px-5">
          <h2 id="review-patient-heading" data-tour="case-review" className="break-words text-title font-semibold"><bdi>{detail.patientName}</bdi></h2>
          <div className="flex flex-wrap gap-1.5">
            <RiskBadge lang={lang} category={detail.category} />
            {detail.redFlags.length > 0 && <span className={cn(tag, tones.high)}><ShieldAlert size={15} aria-hidden="true" />{copy.flags}</span>}
            {detail.medicines.some(({ confirmed }) => !confirmed) && <span className={cn(tag, 'bg-unscheduled-surface text-unscheduled-ink')}>
              <CircleAlert size={15} aria-hidden="true" />{copy.unconfirmed}</span>}
            {draft && <span className={cn(tag, 'bg-unscheduled-surface text-unscheduled-ink')}><FileClock size={15} aria-hidden="true" />{copy.plan}</span>}
            {detail.fake && <span className={cn(tag, 'bg-fake-surface text-fake-ink')}>{copy.demo}</span>}
          </div>
        </div>
        <Risk lang={lang} detail={detail} />
      </section>
      <section aria-labelledby="review-checks-heading" id="review-checks" className={panel}>
        <h3 id="review-checks-heading" className={panelHeading}><ListChecks size={21} className="shrink-0 text-brand" aria-hidden="true" />{copy.checks}</h3>
        {draft && target ? <>
          {checkNotes && <div className="grid gap-3 px-4 py-3 sm:px-5">
            {detail.newerRedFlagCase && <p role="alert" className="flex items-start gap-2 rounded-control bg-red-surface px-3 py-2 text-ui text-red-ink">
              <ShieldAlert size={18} aria-hidden="true" className="mt-0.5 shrink-0" />
              <span>{copy.newerRedFlags}{' '}
                <Link href={reviewHref(lang, detail.newerRedFlagCase)} className="font-semibold underline underline-offset-4 hover:no-underline">{copy.openNewerCase}</Link>
              </span>
            </p>}
            {detail.missingContext && <p className="text-ui text-muted-ink">{copy.unavailableCheck}</p>}
            {detail.needsFastingSignOff && <FastingSignOff lang={lang} target={target} />}
            {detail.approvable && <p className="flex items-center gap-2 text-ui font-semibold text-green-ink">
              <CircleCheck size={20} aria-hidden="true" className="shrink-0" />{copy.noBlocks}
            </p>}
          </div>}
          {detail.issues.length > 0 && <ul className={cn('divide-y divide-line', checkNotes && 'border-t border-line')}>
            {[...detail.issues].sort((a, b) => Number(b.severity === 'block') - Number(a.severity === 'block')).map((issue, index) => {
              const names = issue.medicineIds?.map((id) => detail.medicines.find((medicine) => medicine.id === id)?.name).filter(Boolean);
              const block = issue.severity === 'block';
              return <li key={issue.code + index} className="flex flex-col gap-1 px-4 py-3 text-ui sm:flex-row sm:items-baseline sm:gap-3 sm:px-5">
                <strong className={cn(tag, 'shrink-0', block ? 'bg-red-surface text-red-ink' : 'bg-amber-surface text-amber-ink')}>
                  <CircleAlert size={15} aria-hidden="true" />{block ? copy.blocked : copy.warning}
                </strong>
                <span className="min-w-0">{issueLabel(issue.code, lang)}
                  {names?.length ? <> <bdi className="font-semibold">{names.join(' · ')}</bdi></> : null}</span>
              </li>;
            })}
          </ul>}
        </> : <p className="px-4 py-4 text-ui text-muted-ink sm:px-5">{target ? copy.checksOnApproved : copy.checksOnDraft}</p>}
      </section>
      <Medicines lang={lang} detail={detail} />
      <section aria-labelledby="review-plan-heading" id="review-plan" className={panel}>
        <h3 id="review-plan-heading" className={panelHeading}>{!target || draft ? copy.plan : copy.approved}</h3>
        {target ? <PlanLines lang={lang} detail={detail} target={target} draft={draft} />
          : <p className="px-4 py-4 text-ui text-muted-ink sm:px-5">{copy.linesOnDraft}</p>}
      </section>
      {target && <details className={cn(panel, 'group')}>
        <summary className="flex min-h-tap cursor-pointer list-none items-center gap-2 px-4 py-3 text-section font-semibold hover:bg-brand-soft sm:px-5">
          <History size={21} aria-hidden="true" className="shrink-0 text-brand" />
          <span>{copy.audit} · {number(detail.edits.length, lang)}</span>
          <span className="ms-auto"><DisclosureChevron /></span>
        </summary>
        {detail.edits.length === 0 ? <p className="border-t border-line px-4 py-4 text-ui text-muted-ink sm:px-5">{copy.noChanges}</p>
          : <ul className="divide-y divide-line border-t border-line">
          {detail.edits.map((edit) => <li key={edit.id} className="grid gap-1 px-4 py-3 text-ui sm:px-5">
            <p className="font-semibold"><bdi>{detail.medicines.find(({ id }) => id === edit.new_value.medicine_id)?.name ?? copy.missing}</bdi></p>
            <dl className="grid gap-x-6 gap-y-1 md:grid-cols-2">
              <div className="min-w-0"><dt className="text-caption text-muted-ink">{copy.before}</dt>
                <dd className="break-words">{lineValue(edit.previous_value, lang)}</dd></div>
              <div className="min-w-0"><dt className="text-caption text-muted-ink">{copy.after}</dt>
                <dd className="break-words font-semibold">{lineValue(edit.new_value, lang)}</dd></div>
              {edit.previous_value.medicine_fields && edit.new_value.medicine_fields && <>
                <div className="min-w-0"><dt className="text-caption text-muted-ink">{copy.strength}</dt><dd className="break-words">
                  <bdi>{edit.previous_value.medicine_fields.strength ?? copy.missing}</bdi>
                  {' · '}<bdi>{edit.new_value.medicine_fields.strength ?? copy.missing}</bdi></dd></div>
                <div className="min-w-0"><dt className="text-caption text-muted-ink">{copy.frequency}</dt><dd className="board-figures">
                  {edit.previous_value.medicine_fields.frequency ?? copy.missing}
                  {' · '}{edit.new_value.medicine_fields.frequency ?? copy.missing}</dd></div>
              </>}
            </dl>
            {edit.note && <p className="whitespace-pre-wrap break-words text-muted-ink">{edit.note === 'Sent to prescriber' ? copy.sent : edit.note}</p>}
          </li>)}
        </ul>}
      </details>}
      <section aria-labelledby="review-approve-heading" id="review-decision"
        className="rounded-panel bg-paper shadow-lift lg:sticky lg:bottom-4 lg:z-10">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-4 sm:px-5">
          <div className="grid min-w-0 gap-1">
            <h3 id="review-approve-heading" className="text-section font-semibold">{copy.sections.decision}</h3>
            {flagReview && <p className="text-ui text-muted-ink">{copy.flagsReviewed}{' '}<bdi className="font-semibold text-ink">{flagReview.pharmacistName}</bdi>
              {' · '}{copy.licence} <bdi>{flagReview.licence}</bdi>{' · '}
              <time dateTime={flagReview.reviewedAt} dir="ltr" className="board-figures">{flagReview.reviewedAt}</time>
            </p>}
            {target && draft ? <>
              {signer(staff.name, staff.licence)}
              {!detail.approvable && <p className="text-ui text-muted-ink">{copy.needsReview}{' '}
                <a href="#review-checks-heading" className={textLink}>{copy.checks}</a></p>}
            </> : target && detail.version ? <>
              <p className="flex items-center gap-2 text-ui font-semibold text-green-ink"><CircleCheck size={20} aria-hidden="true" />{copy.approved}</p>
              {signer(detail.version.pharmacist_name, detail.version.licence_number)}
              {detail.photoCleanup && <ReviewMessage id="review.cleanupPending" lang={lang} />}
            </> : <>
              <p className="text-ui text-muted-ink">{copy.noDraft}</p>
              {detail.canStartRedFlagDraft && signer(staff.name, staff.licence)}
            </>}
          </div>
          {target && draft ? <ReviewApproval lang={lang} target={target} disabled={!detail.approvable} cleanup={false} />
            : target && detail.version ? detail.photoCleanup && <ReviewApproval lang={lang} target={target} cleanup />
              : detail.canStartRedFlagDraft && <RedFlagDraft lang={lang} target={caseTarget} />}
        </div>
      </section>
    </div>
  );
}

export function ReviewConsole({ lang, state, caseRequested, demoEnabled }: {
  lang: ShellLanguage; state: ConsoleState; caseRequested: boolean; demoEnabled: boolean;
}) {
  if (state.kind === 'unavailable') return <ReviewMessage id="review.unavailable" lang={lang} />;
  if (state.kind === 'forbidden' || state.kind === 'sign-in') return <div className="grid max-w-patient gap-4">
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
