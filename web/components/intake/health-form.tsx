'use client';

import Link from 'next/link';
import { ArrowLeft, ArrowRight, ClipboardCheck, Store } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { healthQuestions, type PickedAnswers } from '../../lib/engine/red-flags';
import { reviewHealthAnswers, submitHealthAnswers } from '../../lib/intake/actions';
import type { RiskSummary } from '../../lib/intake/model';
import { Message, renderTemplate } from '../../lib/messages';
import { screenHref, type ShellLanguage } from '../../lib/shell/routes';
import { Button, buttonVariants } from '../ui/button';
import { CheckPop, SlideIn } from '../ui/motion';
import { RiskCard } from './risk-card';

const questions = healthQuestions.questions;
const answerClass = 'flex min-h-14 cursor-pointer items-start gap-3 rounded-control border border-line bg-paper px-4 py-3 text-body hover:border-line-strong has-checked:border-brand has-checked:bg-brand-soft has-disabled:cursor-not-allowed has-disabled:opacity-60';
const checkClass = 'mt-1.5 size-5 shrink-0 cursor-pointer accent-brand';
type View = { kind: 'questions'; index: number } | { kind: 'review'; summary: RiskSummary } | { kind: 'submitted' };
type ErrorMessage = 'reviewError' | 'submitError' | 'stale';

export function HealthForm({ lang, intakeId, pharmacyName }: {
  lang: ShellLanguage;
  intakeId: string;
  pharmacyName: string;
}) {
  const [view, setView] = useState<View>({ kind: 'questions', index: 0 });
  const [backwards, setBackwards] = useState(false);
  const [moved, setMoved] = useState(false);
  const [answers, setAnswers] = useState<PickedAnswers>({});
  const [fastAnyway, setFastAnyway] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ErrorMessage>();
  const focus = useRef<HTMLElement>(null);
  useEffect(() => {
    if (view.kind !== 'questions' || view.index > 0 || backwards) focus.current?.focus();
  }, [view, backwards]);

  const question = view.kind === 'questions' ? questions[view.index] : undefined;
  const selected = question ? answers[question.id] : undefined;
  const selectedIds = typeof selected === 'string' ? [selected] : selected ?? [];
  const exclusiveIds = question?.answers.filter((answer) => answer.exclusive).map(({ id }) => id) ?? [];
  const panel = (children: ReactNode) => <SlideIn key={question?.id ?? view.kind} lang={lang} backwards={backwards} appear={moved}>
    {children}
  </SlideIn>;

  function goTo(next: View, back = false) {
    setBackwards(back);
    setMoved(true);
    setView(next);
  }

  function pick(id: string) {
    if (!question) return;
    const value = question.select === 'one' ? id
      : selectedIds.includes(id) ? selectedIds.filter((entry) => entry !== id)
      : exclusiveIds.includes(id) ? [id] : [...selectedIds.filter((entry) => !exclusiveIds.includes(entry)), id];
    setAnswers({ ...answers, [question.id]: value });
    setError(undefined);
  }

  async function next(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (view.kind !== 'questions' || selectedIds.length === 0 || busy) return;
    if (view.index + 1 < questions.length) {
      goTo({ kind: 'questions', index: view.index + 1 });
      return;
    }
    setError(undefined);
    setBusy(true);
    try {
      const result = await reviewHealthAnswers(intakeId, answers);
      if (result.kind === 'assessed') {
        setFastAnyway(false);
        goTo({ kind: 'review', summary: result.summary });
      } else {
        setError(result.kind === 'stale' ? 'stale' : 'reviewError');
      }
    } catch {
      setError('reviewError');
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (view.kind !== 'review' || busy) return;
    setError(undefined);
    setBusy(true);
    try {
      const result = await submitHealthAnswers(intakeId, answers, fastAnyway);
      if (result.kind === 'submitted') goTo({ kind: 'submitted' });
      else setError(result.kind === 'stale' ? 'stale' : 'submitError');
    } catch {
      setError('submitError');
    } finally {
      setBusy(false);
    }
  }

  const errorNotice = error && (
    <div role="alert" className="space-y-1 rounded-control bg-red-surface px-3 py-2 text-body text-red-ink">
      <p><Message id={`intake.${error}`} lang={lang} params={{}} /></p>
      {error === 'stale' && (
        <a href={screenHref('health', lang)} className="inline-flex min-h-tap items-center font-semibold underline">
          <Message id="intake.reload" lang={lang} params={{}} />
        </a>
      )}
    </div>
  );

  if (view.kind === 'submitted') {
    return panel(
      <section className="space-y-4 rounded-panel border border-line bg-surface p-4 sm:p-5">
        <p ref={(node) => { focus.current = node; }} tabIndex={-1} role="status" className="flex items-start gap-3 text-body font-semibold focus:outline-none">
          <span className="grid size-10 shrink-0 place-items-center rounded-control bg-brand text-paper">
            <CheckPop><ClipboardCheck size={22} aria-hidden="true" /></CheckPop>
          </span>
          <span className="pt-1.5"><Message id="intake.submitted" lang={lang} params={{}} /></span>
        </p>
        <Link href={screenHref('draft', lang)} prefetch={false} className={buttonVariants({ className: 'w-full justify-between text-body' })}>
          <Message id="intake.seeCase" lang={lang} params={{}} />
          <ArrowRight size={20} className="directional-icon shrink-0" aria-hidden="true" />
        </Link>
      </section>
    );
  }

  if (view.kind === 'review') {
    const showChoice = view.summary.redFlags.length === 0
      && (view.summary.category === 'high' || view.summary.category === 'incomplete');
    return panel(
      <form onSubmit={submit} className="space-y-4 focus:outline-none" aria-busy={busy} ref={(node) => { focus.current = node; }} tabIndex={-1}>
        <RiskCard lang={lang} summary={view.summary} />
        {showChoice && (
          <label className={answerClass}>
            <input className={checkClass} type="checkbox" checked={fastAnyway} disabled={busy}
              onChange={(event) => setFastAnyway(event.target.checked)} />
            <Message id="intake.fastAnyway" lang={lang} params={{}} />
          </label>
        )}
        <p className="flex items-center gap-3 rounded-panel border border-line bg-surface px-4 py-3 text-body font-semibold">
          <Store size={20} strokeWidth={1.75} className="shrink-0 text-muted-ink" aria-hidden="true" />
          <bdi className="min-w-0 wrap-anywhere">{pharmacyName}</bdi>
        </p>
        {errorNotice}
        <div className="grid gap-2 pt-2">
          <Button type="submit" className="w-full text-body" disabled={busy || error === 'stale'}>
            <Message id={busy ? 'intake.sending' : 'intake.submit'} lang={lang} params={{}} />
          </Button>
          <Button variant="outline" className="w-full text-body"
            disabled={busy} onClick={() => { setError(undefined); goTo({ kind: 'questions', index: 0 }, true); }}>
            <Message id="intake.edit" lang={lang} params={{}} />
          </Button>
        </div>
      </form>
    );
  }
  if (!question) return null;

  const progress = { current: view.index + 1, total: questions.length };
  return panel(
    <form onSubmit={next} className="space-y-6" aria-busy={busy}>
      <div className="space-y-2">
        <p className="board-figures text-ui font-semibold text-muted-ink"><Message id="intake.progress" lang={lang} params={progress} /></p>
        <div className="flex gap-1" role="progressbar" aria-valuemin={0} aria-valuemax={progress.total}
          aria-valuenow={progress.current} aria-label={renderTemplate('intake.progress', progress, lang)}>
          {questions.map(({ id }, index) => (
            <span key={id} aria-hidden="true"
              className={`h-1.5 flex-1 rounded-pill ${index < progress.current ? 'bg-brand' : 'bg-line'}`} />
          ))}
        </div>
      </div>
      <fieldset key={question.id} className="min-w-0 space-y-2" disabled={busy}>
        <legend className="mb-4 w-full font-display text-section font-semibold">
          <span ref={(node) => { focus.current = node; }} tabIndex={-1} className="focus:outline-none">
            <Message id={question.templateId} lang={lang} params={{}} />
          </span>
        </legend>
        {question.answers.map((answer) => (
          <label className={answerClass} key={answer.id}>
            <input className={checkClass} type={question.select === 'one' ? 'radio' : 'checkbox'}
              name={question.id} value={answer.id} checked={selectedIds.includes(answer.id)} onChange={() => pick(answer.id)} />
            <Message id={answer.templateId} lang={lang} params={{}} />
          </label>
        ))}
      </fieldset>
      {errorNotice}
      <div className="flex gap-2">
        {view.index > 0 && (
          <Button variant="outline" className="text-body"
            disabled={busy} onClick={() => { setError(undefined); goTo({ kind: 'questions', index: view.index - 1 }, true); }}>
            <ArrowLeft size={20} className="directional-icon shrink-0" aria-hidden="true" />
            <Message id="intake.back" lang={lang} params={{}} />
          </Button>
        )}
        <Button type="submit" className="flex-1 justify-between gap-2 text-body" disabled={!selectedIds.length || busy || error === 'stale'}>
          <Message id={busy ? 'intake.assessing' : progress.current === progress.total ? 'intake.review' : 'intake.next'}
            lang={lang} params={{}} />
          {!busy && <ArrowRight size={20} className="directional-icon shrink-0" aria-hidden="true" />}
        </Button>
      </div>
    </form>
  );
}
