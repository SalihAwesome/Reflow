'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Clock3, RotateCcw, TriangleAlert } from 'lucide-react';
import { z } from 'zod';
import { minuteCountSchema, type DemoAction } from '../../lib/clock/types';
import { Message } from '../../lib/messages';
import type { ShellLanguage } from '../../lib/shell/routes';
import { Button } from '../ui/button';
import { demoCopy } from './copy';

const resultSchema = z.object({ offsetMs: z.int() });
const arabicDigitOrder = '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹';

type Feedback =
  | { kind: 'idle' }
  | { kind: 'pending' | 'success'; action: DemoAction }
  | { kind: 'error'; action: DemoAction['kind']; id: 'demoClock.retry' | 'demoClock.invalidMinutes' };

export function DemoClockPanel({ lang, date, initialOffsetMs, dateMissing }: {
  lang: ShellLanguage;
  date: string;
  initialOffsetMs: number;
  dateMissing: boolean;
}) {
  const copy = demoCopy[lang];
  const [offsetMs, setOffsetMs] = useState(initialOffsetMs);
  const [feedback, setFeedback] = useState<Feedback>({ kind: 'idle' });
  const [confirmingReset, setConfirmingReset] = useState(false);
  const resetButton = useRef<HTMLButtonElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const focusReset = useRef(false);
  const pending = feedback.kind === 'pending';
  const numberingSystem = lang === 'ar' ? 'arab' : 'latn';
  const day = new Intl.DateTimeFormat(lang, {
    dateStyle: 'long', timeZone: 'Asia/Qatar', numberingSystem,
  }).format(new Date(date));

  useEffect(() => {
    if (!focusReset.current) return;
    (confirmingReset ? cancelButton : resetButton).current?.focus();
    focusReset.current = false;
  }, [confirmingReset]);

  function showResetConfirmation(open: boolean) {
    focusReset.current = true;
    setConfirmingReset(open);
  }

  async function change(action: DemoAction) {
    if (pending) return;
    setFeedback({ kind: 'pending', action });
    try {
      const response = await fetch('/api/clock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(action),
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) throw new Error('Clock change failed');
      setOffsetMs(resultSchema.parse(await response.json()).offsetMs);
      if (action.kind === 'reset') showResetConfirmation(false);
      setFeedback({ kind: 'success', action });
    } catch {
      setFeedback({ kind: 'error', id: 'demoClock.retry', action: action.kind });
    }
  }

  function jump(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const submitter = event.nativeEvent instanceof SubmitEvent ? event.nativeEvent.submitter : undefined;
    const values = new FormData(form, submitter);
    const slot = values.get('slot');
    const rawMinutes = values.get('minutes');
    const digits = typeof rawMinutes === 'string'
      ? rawMinutes.replace(/[٠-٩۰-۹]/gu, (digit) => String(arabicDigitOrder.indexOf(digit) % 10))
      : '';
    const minutes = minuteCountSchema.safeParse(/^\d+$/.test(digits) ? Number(digits) : NaN);
    if (!minutes.success) {
      setFeedback({ kind: 'error', id: 'demoClock.invalidMinutes', action: 'jump' });
      return;
    }
    if (slot === 'iftar' || slot === 'suhoor') void change({ kind: 'jump', slot, minutes: minutes.data });
  }

  function actionFeedback(kind: DemoAction['kind']) {
    if (feedback.kind === 'error' && feedback.action === kind) {
      return (
        <p role="alert" className="mt-3 flex items-start gap-2 rounded-control bg-red-surface px-4 py-3 text-ui text-red-ink">
          <TriangleAlert size={20} aria-hidden="true" className="mt-1 shrink-0" />
          <Message id={feedback.id} params={{}} lang={lang} />
        </p>
      );
    }
    let message = '';
    if (feedback.kind !== 'idle' && feedback.kind !== 'error' && feedback.action.kind === kind) {
      const { action } = feedback;
      if (feedback.kind === 'pending') message = action.kind === 'reset' ? copy.resetting : copy.jumping;
      else if (action.kind === 'reset') message = copy.resetDone;
      else {
        const duration = new Intl.NumberFormat(lang, {
          style: 'unit', unit: 'minute', unitDisplay: 'long', numberingSystem,
        }).format(action.minutes);
        message = action.slot === 'iftar' ? copy.jumpedIftar(duration) : copy.jumpedSuhoor(duration);
      }
    }
    return <p role="status" className={message ? 'mt-3 text-ui font-semibold text-brand-deep' : 'sr-only'}>{message}</p>;
  }

  return (
    <div className="grid gap-5">
      <dl className="grid gap-4 rounded-panel bg-brand-deep p-5 text-paper sm:grid-cols-2 sm:p-6">
        <div>
          <dt className="text-caption text-brand-on-dark">{copy.state}</dt>
          <dd className="mt-1 flex items-center gap-2 text-section font-semibold">
            <Clock3 size={21} aria-hidden="true" />
            {offsetMs === 0 ? copy.real : copy.shifted}
          </dd>
        </div>
        <div>
          <dt className="text-caption text-brand-on-dark">{copy.date}</dt>
          <dd className="mt-1 flex flex-wrap items-center gap-2 text-ui font-semibold">
            <time dateTime={date}>{day}</time>
            <span className="rounded-pill bg-fake-surface px-2 py-1 text-caption text-fake-ink">{copy.data}</span>
          </dd>
          {dateMissing && <dd className="mt-1 text-caption text-brand-on-dark">{copy.noDate}</dd>}
          <dd className="mt-1 text-caption text-brand-on-dark">{copy.timetablePending}</dd>
        </div>
      </dl>

      <form onSubmit={jump} noValidate className="rounded-panel border border-line bg-surface p-5 sm:p-6">
        <h2 className="text-section font-bold">{copy.jump}</h2>
        <div className="mt-4 grid grid-cols-2 items-end gap-3 sm:flex sm:flex-wrap">
          <label className="col-span-2 grid min-w-0 gap-1 text-ui font-semibold">
            {copy.minutes}
            <input name="minutes" inputMode="numeric" defaultValue={new Intl.NumberFormat(lang, { numberingSystem }).format(5)} required
              disabled={pending || confirmingReset}
              className="min-h-tap w-full rounded-control border border-line bg-surface px-3 text-ui tabular-nums" />
          </label>
          <Button type="submit" name="slot" value="iftar" disabled={pending || confirmingReset}>{copy.iftar}</Button>
          <Button type="submit" name="slot" value="suhoor" variant="inverse" disabled={pending || confirmingReset}
            className="border border-line focus-visible:outline-brand">{copy.suhoor}</Button>
        </div>
        {actionFeedback('jump')}
      </form>

      <section className="rounded-panel border border-line bg-surface p-5 sm:p-6">
        <h2 className="text-section font-bold">{copy.reset}</h2>
        <p className="mt-1 text-ui text-muted-ink">{copy.resetWarning}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          {confirmingReset ? (
            <>
              <Button disabled={pending} onClick={() => void change({ kind: 'reset' })}>{copy.confirmReset}</Button>
              <Button ref={cancelButton} variant="inverse" disabled={pending} onClick={() => showResetConfirmation(false)}
                className="border border-line focus-visible:outline-brand">{copy.cancel}</Button>
            </>
          ) : (
            <Button ref={resetButton} variant="inverse" disabled={pending} onClick={() => showResetConfirmation(true)}
              className="gap-2 border border-line focus-visible:outline-brand">
              <RotateCcw size={18} aria-hidden="true" className="directional-icon" />
              {copy.reset}
            </Button>
          )}
        </div>
        {actionFeedback('reset')}
      </section>
    </div>
  );
}
