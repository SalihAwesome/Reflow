'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { ArrowDown, ArrowLeft, CircleCheck, ShieldAlert, TriangleAlert } from 'lucide-react';
import type { Finding, ReviewDetail, ReviewTarget, Staff } from '../../lib/console-review/model';
import { reviewHref } from '../../lib/console-review/routes';
import type { ShellLanguage } from '../../lib/shell/routes';
import { cn } from '../../lib/utils';
import { Message } from '../../lib/messages';
import { Button, buttonVariants } from '../ui/button';
import { redFlagName, reviewCopy } from './copy';
import { formatMoment, formatNumber, RiskBadge, tag } from './display';
import { ApprovePlan, ReviewMessage, ReviewRedFlags, secondary, SignFasting } from './forms';
import { Findings, MedicineCard, medicineCardId } from './medicine';

const panel = 'rounded-panel border border-line bg-surface p-4 sm:p-5';
const caseFindingsId = 'review-first';
const leftOutId = 'review-left-out';

function CaseFindings({ lang, detail, target, caseTarget }: {
  lang: ShellLanguage; detail: ReviewDetail; target: ReviewTarget | null; caseTarget: Omit<ReviewTarget, 'versionId'>;
}) {
  const copy = reviewCopy[lang];
  const asks = (remedy: Finding['remedy']) => detail.blockers.some((item) => item.remedy === remedy);
  return <section id={caseFindingsId} aria-labelledby="review-first-heading" className={cn(panel, 'grid scroll-mt-32 gap-4')}>
    <h2 id="review-first-heading" className="text-section font-semibold">{copy.first}</h2>
    <Findings items={detail.blockers} lang={lang} />
    {detail.newerRedFlagCase && <Link href={reviewHref(lang, detail.newerRedFlagCase)} prefetch={false}
      className={cn(buttonVariants(), 'justify-self-start')}>{copy.openRedFlagCase}</Link>}
    {asks('red-flags') && <div className="grid gap-3 rounded-control bg-red-surface p-4 text-red-ink">
      <p className="flex items-center gap-2 text-ui font-semibold"><ShieldAlert size={20} aria-hidden="true" />{copy.flags}</p>
      <ul className="ms-5 list-disc text-ui">{detail.redFlags.map((flag) => <li key={flag}>{redFlagName(flag, lang)}</li>)}</ul>
      {(target || !detail.version) && <ReviewRedFlags lang={lang} target={target ?? caseTarget} startsPlan={detail.canStartRedFlagDraft} />}
    </div>}
    {asks('fasting') && target && <div className="grid gap-3 rounded-control bg-canvas p-4">
      <p className="text-body font-semibold"><Message id="plan.fasting-not-advised" lang={lang} params={{}} /></p>
      <SignFasting lang={lang} target={target} />
    </div>}
  </section>;
}

export function CaseReview({ lang, detail, staff, risk, history }: {
  lang: ShellLanguage; detail: ReviewDetail; staff: Staff; risk: ReactNode; history: ReactNode;
}) {
  const copy = reviewCopy[lang];
  const [chosen, setChosen] = useState<string | null>();
  const draft = detail.version?.status === 'draft';
  const caseTarget = { caseId: detail.id, actor: staff.id, revision: detail.revision };
  const versioned = detail.version ? { ...caseTarget, versionId: detail.version.id } : null;
  const target = draft ? versioned : null;
  const caseFirst = detail.blockers.length > 0;
  const unresolved = detail.medicines.filter(({ blockers }) => blockers.length > 0);
  // The check belongs to the exact list on screen, so a medicine that joins the list needs a new one.
  const leftOut = JSON.stringify(detail.leftOut);
  const [checkedStops, setCheckedStops] = useState<string>();
  const stopsChecked = checkedStops === leftOut;
  const stopsUnchecked = detail.leftOut.length > 0 && !stopsChecked;
  const left = unresolved.length + Number(caseFirst) + Number(stopsUnchecked);
  // The first medicine that needs work is open until the pharmacist picks another one.
  const [start] = useState(() => caseFirst ? undefined : unresolved[0]?.id);
  const shown = chosen === undefined ? start : chosen;

  function goToNext() {
    const next = caseFirst || stopsUnchecked ? undefined : unresolved.find(({ id }) => id !== shown) ?? unresolved[0];
    if (next) setChosen(next.id);
    requestAnimationFrame(() => {
      const element = document.getElementById(next ? medicineCardId(next.id) : caseFirst ? caseFindingsId : leftOutId);
      element?.scrollIntoView({ block: 'start' });
      element?.querySelector<HTMLElement>('button, a, input')?.focus({ preventScroll: true });
    });
  }

  const { profile } = detail;
  const facts = profile ? [
    profile.age !== null && formatNumber(profile.age, lang) + ' ' + copy.years,
    profile.sex && copy.sex[profile.sex],
    profile.weightKg !== null && formatNumber(profile.weightKg, lang) + ' ' + copy.kilograms,
    copy.sentAt + ' ' + formatMoment(profile.submittedAt, lang),
  ].filter(Boolean).join(' · ') : null;

  return <div className="grid gap-4">
    <Link href={reviewHref(lang)} className="inline-flex min-h-tap items-center gap-2 justify-self-start rounded-control text-ui font-semibold text-brand-deep">
      <ArrowLeft size={19} className="directional-icon shrink-0" aria-hidden="true" />{copy.back}
    </Link>
    <section aria-label={copy.case} className={cn(panel, 'top-0 z-10 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 shadow-panel sm:py-4 md:sticky')}>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h2 data-tour="case-review" className="break-words text-section font-bold"><bdi>{detail.patientName}</bdi></h2>
          <RiskBadge lang={lang} category={detail.category} />
          {detail.redFlags.length > 0 && <span className={cn(tag, 'bg-red-surface text-red-ink')}>
            <ShieldAlert size={15} aria-hidden="true" />{copy.flags}
          </span>}
          {detail.fake && <span className={cn(tag, 'bg-fake-surface text-fake-ink')}>{copy.demo}</span>}
        </div>
        {facts && <p className="mt-1 text-ui text-muted-ink">{facts}</p>}
        {detail.redFlagReview && detail.redFlags.length > 0 && <p className="mt-1 text-ui font-medium text-red-ink">
          {detail.redFlags.map((flag) => redFlagName(flag, lang)).join(' · ')}
        </p>}
      </div>
      {target ? <div className="flex flex-wrap items-center gap-3">
        <p id="review-progress" role="status" className="text-ui font-medium">
          {left === 0 ? <span className="flex items-center gap-1 text-green-ink"><CircleCheck size={19} aria-hidden="true" />{copy.allClear}</span>
            : copy.left + ': ' + formatNumber(left, lang)}
        </p>
        {detail.approvable && !stopsUnchecked ? <ApprovePlan lang={lang} target={target} leftOut={detail.leftOut} /> : <>
          <Button className={cn(secondary, 'gap-2')} onClick={goToNext}>{copy.next}<ArrowDown size={18} aria-hidden="true" /></Button>
          <Button disabled aria-describedby="review-progress">{copy.approve}</Button>
        </>}
      </div> : detail.version ? <p className="flex items-center gap-2 text-ui font-semibold text-green-ink">
        <CircleCheck size={21} aria-hidden="true" />{copy.approved}
      </p> : detail.laterCase && !caseFirst
        ? <Link href={reviewHref(lang, detail.laterCase)} prefetch={false} className={buttonVariants()}>{copy.openNewerCase}</Link>
        : <p className="text-ui text-muted-ink">{copy.noDraft}</p>}
      {detail.approvable && <p className="w-full text-ui text-muted-ink">
        {copy.approveAs} <bdi>{staff.name}</bdi> · {copy.licence} <bdi>{staff.licence}</bdi>
      </p>}
    </section>
    {detail.version && !draft && versioned && <section className={cn(panel, 'grid gap-3')}>
      <p className="text-ui">{copy.approvedBy} <bdi>{detail.version.pharmacist_name}</bdi> · {copy.licence} <bdi>{detail.version.licence_number}</bdi></p>
      {detail.photoCleanup && <><ReviewMessage id="review.cleanupPending" lang={lang} /><ApprovePlan lang={lang} target={versioned} leftOut={detail.leftOut} cleanup /></>}
    </section>}
    {caseFirst && <CaseFindings lang={lang} detail={detail} target={target} caseTarget={caseTarget} />}
    {detail.leftOut.length > 0 && <section id={leftOutId} aria-labelledby="current-medicines-heading"
      className="grid scroll-mt-32 gap-3 rounded-panel bg-amber-surface p-4 text-amber-ink sm:p-5">
      <h2 id="current-medicines-heading" className="flex items-center gap-2 text-section font-semibold">
        <TriangleAlert size={21} aria-hidden="true" className="shrink-0" />{copy.leftOut}
      </h2>
      <p className="text-ui"><Message id="console.left-out" lang={lang} params={{}} /></p>
      <ul className="ms-5 list-disc text-ui font-semibold">{detail.leftOut.map((name) => <li key={name}><bdi>{name}</bdi></li>)}</ul>
      <label className="flex min-h-tap items-center gap-3 text-ui">
        <input type="checkbox" checked={stopsChecked} onChange={(event) => setCheckedStops(event.target.checked ? leftOut : undefined)} className="size-5 shrink-0 accent-brand" />
        <Message id="console.left-out-checked" lang={lang} params={{}} />
      </label>
    </section>}
    <section aria-labelledby="review-medicines-heading" className="grid gap-3">
      <h2 id="review-medicines-heading" className="text-section font-semibold">{copy.medicines}</h2>
      {detail.medicines.length === 0 ? <p className="text-ui text-muted-ink">{copy.noMedicines}</p> : <ul className="grid gap-3">
        {detail.medicines.map((medicine) => <MedicineCard key={medicine.id} lang={lang} detail={detail} medicine={medicine} target={target}
          open={shown === medicine.id} onToggle={() => setChosen(shown === medicine.id ? null : medicine.id)} />)}
      </ul>}
      {detail.warnings.length > 0 && <Findings items={detail.warnings} lang={lang} warning />}
    </section>
    {risk}
    {history}
  </div>;
}
