'use client';

import { useActionState, useState } from 'react';
import { Message, renderTemplate } from '../../lib/messages';
import { approveNormalSchedule, type SwitchBackStatus } from '../../lib/ramadan/actions';
import type { ReportPatient } from '../../lib/ramadan/model';
import type { ShellLanguage } from '../../lib/shell/routes';
import { reviewCopy } from '../console-review/copy';
import { Button } from '../ui/button';

const field = 'block min-h-tap w-full min-w-0 rounded-control border border-line bg-paper px-2 text-ui focus-visible:outline-brand';
const feedback = {
  approved: 'ramadan.success',
  invalid: 'ramadan.invalid',
  changed: 'ramadan.changed',
  held: 'ramadan.held',
  error: 'ramadan.save-error',
};

export function NormalScheduleForm({ lang, versionId, medicines }: {
  lang: ShellLanguage;
  versionId: string;
  medicines: ReportPatient['medicines'];
}) {
  const [status, action, pending] = useActionState<SwitchBackStatus, FormData>(
    approveNormalSchedule.bind(null, versionId, medicines.map(({ id, frequency, wholeDoses }) => ({ id, frequency, wholeDoses }))),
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
    <h4 className="text-body font-bold"><Message id="ramadan.normal" lang={lang} params={{}} /></h4>
    <p className="text-ui text-muted-ink"><Message id="ramadan.switch-details" lang={lang} params={{}} /></p>
    {medicines.map((medicine) => <fieldset key={medicine.id} className="min-w-0 space-y-2 border-b border-line pb-3">
      <legend className="wrap-anywhere text-ui font-semibold"><bdi>{medicine.name}</bdi></legend>
      {medicine.draftRule && <p className="text-ui font-medium text-amber-ink">{reviewCopy[lang].unsigned}</p>}
      {Array.from({ length: medicine.frequency }, (_, index) => (
        <div key={index} className="grid grid-cols-2 gap-x-2 gap-y-1">
          <p className="col-span-2 text-caption text-muted-ink">
            <Message id="ramadan.dose-row" lang={lang} params={{ count: index + 1 }} />
          </p>
          <label className="min-w-0 space-y-1 text-caption text-muted-ink">
            <span className="block"><Message id="ramadan.dose-time" lang={lang} params={{}} /></span>
            <input type="time" dir="ltr" required className={field} {...input(medicine.id + '-time-' + index)} />
          </label>
          <label className="min-w-0 space-y-1 text-caption text-muted-ink">
            <span className="block">
              {medicine.unit === 'tablets' || medicine.unit === 'tablet'
                ? renderTemplate('ramadan.tablets', {}, lang)
                : renderTemplate('ramadan.prescribed-dose', {}, lang)}
            </span>
            <input type="number" dir="ltr" step={medicine.wholeDoses ? 1 : 'any'} inputMode="decimal" required
              className={field} {...input(medicine.id + '-quantity-' + index)} />
          </label>
        </div>
      ))}
      {medicine.requiresPrescriber && <label className="block space-y-1 text-caption text-muted-ink">
        <span className="block"><Message id="ramadan.prescriber" lang={lang} params={{}} /></span>
        <input type="text" maxLength={200} required className={field} {...input(medicine.id + '-prescriber')} />
      </label>}
    </fieldset>)}
    <Button type="submit" disabled={pending || status === 'approved'}>
      <Message id={pending ? 'ramadan.approving' : 'ramadan.switch'} lang={lang} params={{}} />
    </Button>
    {status !== 'idle' && <p role={status === 'approved' ? 'status' : 'alert'}
      className={status === 'approved' ? 'text-ui text-brand-deep' : 'text-ui text-red-ink'}>
      <Message id={feedback[status]} lang={lang} params={{}} />
    </p>}
  </form>;
}
