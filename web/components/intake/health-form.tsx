'use client';

import Link from 'next/link';
import { ArrowLeft, ArrowRight, ClipboardCheck } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { healthQuestions, type PickedAnswers } from '../../lib/engine/red-flags';
import { reviewHealthAnswers, submitHealthAnswers } from '../../lib/intake/actions';
import type { RiskSummary } from '../../lib/intake/model';
import { Message, renderTemplate } from '../../lib/messages';
import { screenHref, type ShellLanguage } from '../../lib/shell/routes';
import { Button, buttonVariants } from '../ui/button';
import { CheckPop, SlideIn } from '../ui/motion';
import { RiskCard } from './risk-card';

const answerClass = 'flex min-h-tap cursor-pointer items-start gap-3 rounded-control border border-line bg-surface px-3 py-2 text-body has-checked:border-brand has-checked:bg-brand-soft';
const checkClass = 'mt-1.5 size-5 shrink-0 accent-brand';
type View = { kind: 'questions'; index: number } | { kind: 'review'; summary: RiskSummary } | { kind: 'submitted' };
type ErrorMessage = 'reviewError' | 'submitError' | 'stale';

export function HealthForm({ lang, intakeId, pharmacyName, sex }: {
  lang: ShellLanguage;
  intakeId: string;
  pharmacyName: string;
  sex?: 'male' | 'female' | null;
}) {
  const questions = sex === 'male' ? healthQuestions.questions.filter(({ id }) => id !== 'pregnancy') : healthQuestions.questions;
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
    <div role="alert" className="space-y-2 rounded-control bg-red-surface p-3 text-body text-red-ink">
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
      <section className="space-y-4 rounded-panel border border-line bg-surface p-4">
        <p ref={(node) => { focus.current = node; }} tabIndex={-1} role="status" className="flex items-start gap-3 text-body font-semibold">
          <CheckPop><ClipboardCheck className="shrink-0 text-brand" size={24} aria-hidden="true" /></CheckPop>
          <Message id="intake.submitted" lang={lang} params={{}} />
        </p>
        <Link href={screenHref('draft', lang)} prefetch={false} className={buttonVariants({ className: 'w-full text-body' })}>
          <Message id="intake.seeCase" lang={lang} params={{}} />
        </Link>
      </section>
    );
  }

  if (view.kind === 'review') {
    const showChoice = view.summary.redFlags.length === 0
      && (view.summary.category === 'high' || view.summary.category === 'incomplete');
    return panel(
      <form onSubmit={submit} className="space-y-4" aria-busy={busy} ref={(node) => { focus.current = node; }} tabIndex={-1}>
        <RiskCard lang={lang} summary={view.summary} />
        {showChoice && (
          <label className={answerClass}>
            <input className={checkClass} type="checkbox" checked={fastAnyway} disabled={busy}
              onChange={(event) => setFastAnyway(event.target.checked)} />
            <Message id="intake.fastAnyway" lang={lang} params={{}} />
          </label>
        )}
        <p className="text-body font-semibold"><bdi>{pharmacyName}</bdi></p>
        {errorNotice}
        <Button type="submit" className="w-full text-body" disabled={busy || error === 'stale'}>
          <Message id={busy ? 'intake.sending' : 'intake.submit'} lang={lang} params={{}} />
        </Button>
        <Button className="w-full border border-line bg-surface text-body text-brand-deep hover:bg-brand-soft"
          disabled={busy} onClick={() => { setError(undefined); goTo({ kind: 'questions', index: 0 }, true); }}>
          <Message id="intake.edit" lang={lang} params={{}} />
        </Button>
      </form>
    );
  }
  if (!question) return null;

  const progress = { current: view.index + 1, total: questions.length };
  return panel(
    <form onSubmit={next} className="space-y-4" aria-busy={busy}>
      <div className="space-y-2">
        <p className="text-body font-semibold text-brand-deep"><Message id="intake.progress" lang={lang} params={progress} /></p>
        <div className="flex gap-1" role="progressbar" aria-valuemin={0} aria-valuemax={progress.total}
          aria-valuenow={progress.current} aria-label={renderTemplate('intake.progress', progress, lang)}>
          {questions.map(({ id }, index) => (
            <span key={id} aria-hidden="true"
              className={`h-2 flex-1 rounded-pill ${index < progress.current ? 'bg-brand' : 'bg-line'}`} />
          ))}
        </div>
      </div>
      <fieldset key={question.id} className="min-w-0 space-y-2" disabled={busy}>
        <legend className="mb-3 w-full text-section font-bold">
          <span ref={(node) => { focus.current = node; }} tabIndex={-1}>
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
          <Button className="gap-2 border border-line bg-surface text-body text-brand-deep hover:bg-brand-soft"
            disabled={busy} onClick={() => { setError(undefined); goTo({ kind: 'questions', index: view.index - 1 }, true); }}>
            <ArrowLeft size={20} className="directional-icon shrink-0" aria-hidden="true" />
            <Message id="intake.back" lang={lang} params={{}} />
          </Button>
        )}
        <Button type="submit" className="flex-1 gap-2 text-body" disabled={!selectedIds.length || busy || error === 'stale'}>
          <Message id={busy ? 'intake.assessing' : progress.current === progress.total ? 'intake.review' : 'intake.next'}
            lang={lang} params={{}} />
          {!busy && <ArrowRight size={20} className="directional-icon shrink-0" aria-hidden="true" />}
        </Button>
      </div>
    </form>
  );
}
