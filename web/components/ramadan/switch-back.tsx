'use client';

import { useActionState, useState } from 'react';
import { Message, renderTemplate } from '../../lib/messages';
import { approveNormalSchedule, type SwitchBackStatus } from '../../lib/ramadan/actions';
import type { ReportPatient } from '../../lib/ramadan/model';
import type { ShellLanguage } from '../../lib/shell/routes';
import { reviewCopy } from '../console-review/copy';
import { Button } from '../ui/button';

const field = 'board-figures block min-h-tap w-full min-w-0 rounded-control border border-line-strong bg-paper px-3 text-body disabled:bg-canvas';
const label = 'min-w-0 space-y-1 text-ui font-semibold';
const feedback = {
  approved: 'ramadan.success',
  invalid: 'ramadan.invalid',
  changed: 'ramadan.changed',
  error: 'ramadan.save-error',
};

export function NormalScheduleForm({ lang, versionId, medicines }: {
  lang: ShellLanguage;
  versionId: string;
  medicines: ReportPatient['medicines'];
}) {
  const [status, action, pending] = useActionState<SwitchBackStatus, FormData>(
    approveNormalSchedule.bind(null, versionId, medicines.map(({ id, frequency }) => ({ id, frequency }))),
    'idle',
  );
  const [fields, setFields] = useState<Record<string, string>>({});
  function input(name: string) {
    return {
      name,
      value: fields[name] ?? '',
      onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
        const { value } = event.currentTarget;
        if (event.currentTarget.type === 'number') {
          event.currentTarget.setCustomValidity(
            value !== '' && !(event.currentTarget.valueAsNumber > 0)
              ? renderTemplate('ramadan.invalid', {}, lang) : '',
          );
        }
        setFields((previous) => ({ ...previous, [name]: value }));
      },
    };
  }
  if (!medicines.length) return null;

  return <form action={action} className="mt-4 space-y-3 border-t border-line pt-4">
    <div className="space-y-1">
      <h4 className="font-display text-body font-semibold"><Message id="ramadan.normal" lang={lang} params={{}} /></h4>
      <p className="text-ui text-muted-ink"><Message id="ramadan.switch-details" lang={lang} params={{}} /></p>
    </div>
    {medicines.map((medicine) => <fieldset key={medicine.id} className="min-w-0 space-y-3 border-b border-line pb-4">
      <legend className="mb-2 wrap-anywhere text-body font-semibold"><bdi>{medicine.name}</bdi></legend>
      {medicine.draftRule && <p className="w-fit rounded-pill bg-amber-surface px-2 py-1 text-caption font-semibold text-amber-ink">{reviewCopy[lang].unsigned}</p>}
      {Array.from({ length: medicine.frequency }, (_, index) => (
        <div key={index} className="grid grid-cols-2 gap-x-3 gap-y-1">
          <p className="board-figures col-span-2 text-ui text-muted-ink">
            <Message id="ramadan.dose-row" lang={lang} params={{ count: index + 1 }} />
          </p>
          <label className={label}>
            <span className="block"><Message id="ramadan.dose-time" lang={lang} params={{}} /></span>
            <input type="time" dir="ltr" required className={field} {...input(medicine.id + '-time-' + index)} />
          </label>
          <label className={label}>
            <span className="block">
              {medicine.unit === 'tablets' || medicine.unit === 'tablet'
                ? renderTemplate('ramadan.tablets', {}, lang)
                : renderTemplate('ramadan.prescribed-dose', {}, lang)}
            </span>
            <input type="number" dir="ltr" step="any" inputMode="decimal" required
              className={field} {...input(medicine.id + '-quantity-' + index)} />
          </label>
        </div>
      ))}
      {medicine.requiresPrescriber && <label className={'block ' + label}>
        <span className="block"><Message id="ramadan.prescriber" lang={lang} params={{}} /></span>
        <input type="text" maxLength={200} required className={field} {...input(medicine.id + '-prescriber')} />
      </label>}
    </fieldset>)}
    <Button type="submit" disabled={pending || status === 'approved'}>
      <Message id={pending ? 'ramadan.approving' : 'ramadan.switch'} lang={lang} params={{}} />
    </Button>
    {status !== 'idle' && <p role={status === 'approved' ? 'status' : 'alert'}
      className={status === 'approved' ? 'text-ui font-semibold text-green-ink' : 'text-ui font-semibold text-red-ink'}>
      <Message id={feedback[status]} lang={lang} params={{}} />
    </p>}
  </form>;
}
