'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CircleAlert, CircleCheck, Droplet, TriangleAlert } from 'lucide-react';
import { topics } from '../../lib/contracts';
import { acknowledgeCheckIn, saveCheckIn } from '../../lib/daily-use/actions';
import { checkInAlert, checkInSchema, symptoms, units, type CheckIn } from '../../lib/daily-use/safety';
import { Message, renderTemplate } from '../../lib/messages';
import type { ShellLanguage } from '../../lib/shell/routes';
import { Button } from '../ui/button';
import { BreakFastGuide } from './guide';

const fieldClass = 'block w-full min-h-tap rounded-control border border-line-strong bg-paper px-3 text-body font-normal disabled:bg-canvas disabled:text-muted-ink';
const optionClass = 'press-feedback flex min-h-tap cursor-pointer items-center gap-3 rounded-control border border-line bg-paper px-3 text-body hover:border-line-strong has-checked:border-brand has-checked:bg-brand-soft has-disabled:cursor-not-allowed has-disabled:opacity-60';

export function DailyCheckIn({ lang, openAlert = null }: { lang: ShellLanguage; openAlert?: string | null }) {
  const router = useRouter();
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'invalid' | 'failed'>('idle');
  const [unit, setUnit] = useState<(typeof units)[number]>(units[0]);
  const [red, setRed] = useState<{ id: string; recorded: boolean } | null>(
    openAlert ? { id: openAlert, recorded: true } : null,
  );
  const [acknowledging, setAcknowledging] = useState(false);
  const [ackFailed, setAckFailed] = useState(false);
  const caseId = useRef<{ id: string; fields: string } | null>(null);
  const pendingRed = useRef<CheckIn | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const guide = useRef<HTMLDivElement>(null);
  const alertId = red?.id;

  useEffect(() => {
    if (alertId) guide.current?.focus();
  }, [alertId]);

  async function persist(entry: CheckIn, urgent: boolean) {
    setStatus('saving');
    const saved = await saveCheckIn(entry).catch(() => false);
    setStatus(saved ? 'saved' : 'failed');
    if (!saved) return;
    if (urgent) setRed({ id: entry.id, recorded: true });
    caseId.current = null;
    pendingRed.current = null;
    formRef.current?.reset();
  }

  function submit(form: HTMLFormElement, brokeFast: boolean) {
    if (status === 'saving' || red) return;
    const data = new FormData(form);
    const value = String(data.get('reading') ?? '').trim();
    const fields = {
      symptoms: data.getAll('symptoms'),
      reading: value ? { value: Number(value), unit } : null,
      brokeFast,
    };
    const key = JSON.stringify(fields);
    const id = caseId.current?.fields === key ? caseId.current.id : crypto.randomUUID();
    const parsed = checkInSchema.safeParse({ ...fields, id });
    if (!parsed.success) {
      setStatus('invalid');
      return;
    }
    caseId.current = { id, fields: key };
    const type = checkInAlert(parsed.data);
    const urgent = type !== null && topics.events.levels.value[type] === 'red';
    if (urgent) {
      pendingRed.current = parsed.data;
      setRed({ id, recorded: false });
    }
    void persist(parsed.data, urgent);
  }

  async function acknowledge() {
    if (!red?.recorded || acknowledging) return;
    setAcknowledging(true);
    setAckFailed(false);
    const saved = await acknowledgeCheckIn(red.id).catch(() => false);
    if (saved) {
      setRed(null);
      router?.refresh();
    } else {
      setAckFailed(true);
    }
    setAcknowledging(false);
  }

  return <section className="space-y-3" aria-labelledby="check-in-heading">
    {red && <div ref={guide} tabIndex={-1} className="space-y-4 rounded-panel border border-red-ink/40 bg-red-surface p-4">
      <div role="alert" aria-label={renderTemplate('daily-use.red-alert', {}, lang)} className="flex items-start gap-3 text-body font-semibold text-red-ink">
        <TriangleAlert size={22} aria-hidden="true" className="mt-1 shrink-0" />
        <p><Message id={'daily-use.' + (red.recorded ? 'alert-raised' : status === 'failed' ? 'save-error' : 'alert-pending')} lang={lang} params={{}} /></p>
      </div>
      <BreakFastGuide lang={lang} inline />
      {red.recorded && <Button variant="outline" onClick={acknowledge} disabled={acknowledging} className="w-full text-body">
        <Message id={acknowledging ? 'daily-use.saving' : 'daily-use.acknowledge'} lang={lang} params={{}} />
      </Button>}
      {!red.recorded && status === 'failed' && <Button variant="outline" className="w-full text-body" onClick={() => {
        if (pendingRed.current) void persist(pendingRed.current, true);
      }}><Message id="patient-plan.retry" lang={lang} params={{}} /></Button>}
      {ackFailed && <p role="alert" className="text-body font-semibold text-red-ink"><Message id="daily-use.save-error" lang={lang} params={{}} /></p>}
    </div>}
    <header className="space-y-1">
      <h2 id="check-in-heading" className="flex items-center gap-2 text-section font-semibold">
        <Droplet size={22} aria-hidden="true" className="text-muted-ink" />
        <Message id="daily-use.check-in" lang={lang} params={{}} />
      </h2>
      <p className="text-body text-muted-ink"><Message id="daily-use.meter-help" lang={lang} params={{}} /></p>
    </header>
    <form ref={formRef} onSubmit={(event) => {
      event.preventDefault();
      const submitter = (event.nativeEvent as SubmitEvent).submitter;
      submit(event.currentTarget, submitter?.getAttribute('value') === 'broke-fast');
    }} className="overflow-hidden rounded-panel border border-line bg-surface">
      <fieldset disabled={status === 'saving' || red !== null} className="divide-y divide-line">
        <div className="grid grid-cols-2 gap-3 px-4 py-4">
          <label className="min-w-0 space-y-1 text-ui font-semibold">
            <Message id="daily-use.reading" lang={lang} params={{}} />
            <input name="reading" type="number" min="0" step="any" inputMode="decimal" dir="ltr" className={fieldClass + ' board-figures'} />
          </label>
          <label className="min-w-0 space-y-1 text-ui font-semibold">
            <Message id="daily-use.unit" lang={lang} params={{}} />
            <select name="unit" dir="ltr" className={fieldClass} value={unit}
              onChange={(event) => setUnit(event.target.value === units[1] ? units[1] : units[0])}>
              {units.map((unit) => <option key={unit}>{unit}</option>)}
            </select>
          </label>
        </div>
        <div className="px-4 py-4"><fieldset>
          <legend className="mb-2 text-ui font-semibold"><Message id="daily-use.symptoms" lang={lang} params={{}} /></legend>
          <div className="grid gap-2 compact:grid-cols-2">
            {symptoms.map((symptom) => <label key={symptom} className={optionClass}>
              <input type="checkbox" name="symptoms" value={symptom} className="size-5 shrink-0 accent-brand" />
              <Message id={'daily-use.symptom.' + symptom} lang={lang} params={{}} />
            </label>)}
          </div>
        </fieldset></div>
        <div className="flex flex-wrap gap-2 px-4 py-4">
          <Button type="submit" className="grow text-body"><Message id={status === 'saving' ? 'daily-use.saving' : 'daily-use.save'} lang={lang} params={{}} /></Button>
          <Button type="submit" value="broke-fast" variant="outline" className="grow text-body">
            <Message id="safety.break-fast.i-broke-my-fast" lang={lang} params={{}} />
          </Button>
        </div>
      </fieldset>
      {status === 'saved' && <p role="status" className="flex items-center gap-2 border-t border-line bg-green-surface px-4 py-3 text-body font-semibold text-green-ink">
        <CircleCheck size={20} aria-hidden="true" className="shrink-0" />
        <Message id="daily-use.saved" lang={lang} params={{}} />
      </p>}
      {(status === 'invalid' || (status === 'failed' && !red)) && <p role="alert" className="flex items-start gap-2 border-t border-line bg-red-surface px-4 py-3 text-body font-semibold text-red-ink">
        <CircleAlert size={20} aria-hidden="true" className="mt-1 shrink-0" />
        <Message id={status === 'invalid' ? 'daily-use.invalid' : 'daily-use.save-error'} lang={lang} params={{}} />
      </p>}
    </form>
  </section>;
}
