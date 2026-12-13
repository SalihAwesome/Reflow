import Link from 'next/link';
import type { ReactNode } from 'react';
import { ChevronDown, ChevronRight, CircleAlert, Database, History as HistoryIcon, ShieldAlert } from 'lucide-react';
import type { ConsoleState, QueueResponse, ReviewDetail } from '../../lib/console-review/model';
import { reviewHref } from '../../lib/console-review/routes';
import type { ShellLanguage } from '../../lib/shell/routes';
import { idfDar } from '../../lib/engine/risk';
import { cn } from '../../lib/utils';
import { Message } from '../../lib/messages';
import { signInDemoPharmacist } from '../../lib/console-review/actions';
import { DemoAccess } from '../demo-clock/demo-access';
import { StaggeredItem } from '../ui/motion';
import { CaseReview } from './case';
import { arabicFactorName, reviewCopy } from './copy';
import { doseText, formatMoment, formatNumber, RiskBadge, tag, timingText } from './display';
import { ConsoleForbidden } from './forbidden';
import { ReviewMessage, ReviewSignIn } from './forms';

function Queue({ lang, queue }: { lang: ShellLanguage; queue: QueueResponse['queue'] }) {
  const copy = reviewCopy[lang];
  return (
    <section aria-labelledby="review-queue-heading" className="rounded-panel border border-line bg-surface">
      <header className="p-4 sm:p-6">
        <h2 id="review-queue-heading" className="flex items-center justify-between gap-3 text-section font-bold">
          {copy.queue}
          <span className="rounded-pill bg-brand-soft px-3 py-1 text-body tabular-nums text-brand-deep">
            {formatNumber(queue.length, lang)}
          </span>
        </h2>
        <p data-tour={queue.length === 0 ? 'case-review' : undefined} className="mt-1 text-ui text-muted-ink">
          {queue.length === 0 ? <Message id="review.empty" lang={lang} params={{}} /> : copy.queueHint}
        </p>
      </header>
      {queue.length > 0 && <ul className="divide-y divide-line border-t border-line px-2 py-1 sm:px-3">
        {queue.map((item, index) => {
          const facts = [
            item.submittedAt && copy.sentAt + ' ' + formatMoment(item.submittedAt, lang),
            item.medicineCount && copy.medicines + ': ' + formatNumber(item.medicineCount, lang),
          ].filter(Boolean).join(' · ');
          return <StaggeredItem key={item.id} index={index} className="py-1">
            <Link href={reviewHref(lang, item.id)} data-tour={index === 0 ? 'case-review' : undefined} prefetch={false}
              className="flex min-h-tap items-center gap-3 rounded-control px-2 py-3 hover:bg-brand-soft focus-visible:bg-brand-soft active:bg-brand-soft sm:px-3">
              <span className="grid min-w-0 flex-1 gap-3 lg:grid-cols-12 lg:items-center lg:gap-4">
                <span className="min-w-0 lg:col-span-5">
                  <span className="block wrap-anywhere text-body font-bold"><bdi>{item.name}</bdi></span>
                  {facts && <span className="mt-1 block text-ui tabular-nums text-muted-ink">{facts}</span>}
                </span>
                <span className="flex flex-wrap gap-2 lg:col-span-7">
                  <RiskBadge lang={lang} category={item.category} />
                  {item.redFlags.length > 0 && <span className={cn(tag, 'bg-red-surface text-red-ink')}>
                    <ShieldAlert size={15} aria-hidden="true" />{copy.flags}</span>}
                  {item.unconfirmed && <span className={cn(tag, 'bg-amber-surface text-amber-ink')}>
                    <CircleAlert size={15} aria-hidden="true" />{copy.unconfirmed}</span>}
                  {item.status !== 'review' && item.status !== 'draft' && <span className={cn(tag, 'bg-amber-surface text-amber-ink')}>
                    <CircleAlert size={15} aria-hidden="true" />{copy.photoPending}</span>}
                  {item.newerCase && <span className={cn(tag, 'bg-unscheduled-surface text-unscheduled-ink')}>
                    <HistoryIcon size={15} aria-hidden="true" />{copy.olderCase}</span>}
                  {item.fake && <span className={cn(tag, 'bg-fake-surface text-fake-ink')}>
                    <Database size={15} aria-hidden="true" />{copy.demo}</span>}
                </span>
              </span>
              <ChevronRight size={20} className="directional-icon shrink-0 text-brand" aria-hidden="true" />
            </Link>
          </StaggeredItem>;
        })}
      </ul>}
    </section>
  );
}

function Collapsed({ title, children }: { title: ReactNode; children: ReactNode }) {
  return <details className="group rounded-panel border border-line bg-surface px-4 sm:px-5">
    <summary className="flex min-h-tap cursor-pointer list-none items-center justify-between gap-3 py-3 text-body font-semibold">
      <span>{title}</span><ChevronDown size={20} className="shrink-0 text-brand group-open:rotate-180" aria-hidden="true" />
    </summary>
    <div className="grid gap-2 pb-4">{children}</div>
  </details>;
}

function Risk({ lang, detail }: { lang: ShellLanguage; detail: ReviewDetail }) {
  const copy = reviewCopy[lang];
  const review = detail.redFlagReview;
  const title = <>{copy.riskFactors}
    {detail.score !== null && <span className="text-ui font-normal text-muted-ink"> · {copy.score} {formatNumber(detail.score, lang)}</span>}</>;
  return <Collapsed title={title}>
    {detail.riskReason && <p className="break-words text-ui text-muted-ink">{detail.riskReason}</p>}
    {review && <p className="text-ui">{copy.flagsReviewed} <bdi>{review.pharmacistName}</bdi> · {copy.licence} <bdi>{review.licence}</bdi>
      {' · '}<time dateTime={review.reviewedAt}>{formatMoment(review.reviewedAt, lang)}</time></p>}
    {detail.factors.length === 0 ? <p className="text-ui text-muted-ink">{copy.noFactors}</p> : <dl className="divide-y divide-line">
      {detail.factors.map((factor) => <div key={factor.id} className="flex items-center justify-between gap-3 py-2 text-ui">
        <dt>{(lang === 'ar' && arabicFactorName(factor.id)) || idfDar.elements.find(({ id }) => id === factor.id)?.name || factor.id}</dt>
        <dd className="tabular-nums">{formatNumber(factor.points, lang)}</dd>
      </div>)}
    </dl>}
  </Collapsed>;
}

type EditedLine = ReviewDetail['edits'][number]['new_value'];

function History({ lang, detail }: { lang: ShellLanguage; detail: ReviewDetail }) {
  const copy = reviewCopy[lang];
  if (!detail.version) return null;
  const summary = (line: EditedLine) => {
    const entry = line.medicine_fields;
    return [
      timingText(line, lang), line.kind === 'scheduled' && doseText(line, lang), line.prescriber_name,
      entry?.product, entry?.strength, entry?.frequency && copy.frequency + ': ' + formatNumber(entry.frequency, lang),
    ].filter((part) => !!part);
  };
  const row = (title: string, line: EditedLine) => <p className="break-words"><span className="text-muted-ink">{title}:</span>{' '}
    {summary(line).map((part, index) => <span key={index}>{index > 0 && ' · '}<bdi>{part}</bdi></span>)}
  </p>;
  return <Collapsed title={<>{copy.audit} ({formatNumber(detail.edits.length, lang)})</>}>
    {detail.edits.length === 0 ? <p className="text-ui text-muted-ink">{copy.noChanges}</p> : <ul className="divide-y divide-line">
      {detail.edits.map((edit) => <li key={edit.id} className="grid gap-1 py-3 text-ui">
        <p className="font-semibold"><bdi>{detail.medicines.find(({ id }) => id === edit.new_value.medicine_id)?.name || copy.unnamed}</bdi>
          <time dateTime={edit.edited_at} className="font-normal text-muted-ink"> · {formatMoment(edit.edited_at, lang)}</time>
        </p>
        {row(copy.before, edit.previous_value)}
        {row(copy.after, edit.new_value)}
        {edit.note && <p className="whitespace-pre-wrap break-words text-muted-ink">{edit.note === 'Sent to prescriber' ? copy.sent : edit.note}</p>}
      </li>)}
    </ul>}
  </Collapsed>;
}

export function ReviewConsole({ lang, state, caseRequested, demoEnabled }: {
  lang: ShellLanguage; state: ConsoleState; caseRequested: boolean; demoEnabled: boolean;
}) {
  if (state.kind === 'unavailable') return <ReviewMessage id="review.unavailable" lang={lang} />;
  if (state.kind === 'forbidden' || state.kind === 'sign-in') return <div className="grid max-w-patient gap-5">
    {state.kind === 'forbidden' && <ConsoleForbidden lang={lang} />}
    <ReviewSignIn lang={lang} />
    {demoEnabled && <DemoAccess lang={lang} signInAction={signInDemoPharmacist.bind(null, lang)} />}
  </div>;
  if (state.kind !== 'ready') return null;
  if (state.detail) return <CaseReview key={state.detail.id} lang={lang} detail={state.detail} staff={state.staff}
    risk={<Risk lang={lang} detail={state.detail} />} history={<History lang={lang} detail={state.detail} />} />;
  return <div className="grid gap-3">
    {caseRequested && <ReviewMessage id="review.caseMissing" lang={lang} />}
    <Queue lang={lang} queue={state.queue} />
  </div>;
}
