import { Pencil } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { onboardingCopy } from '../../lib/onboarding/copy';
import type { OnboardingState } from '../../lib/onboarding/model';
import { shellCopy } from '../../lib/shell/copy';
import type { ShellLanguage } from '../../lib/shell/routes';
import { DemoWarning } from '../accounts/demo-warning';
import { Button } from '../ui/button';

export function ProfileSummary({ lang, account, saved, onEdit }: {
  lang: ShellLanguage; account: Extract<OnboardingState, { kind: 'ready' }>; saved: boolean; onEdit: () => void;
}) {
  const copy = onboardingCopy[lang];
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (saved) title.current?.focus(); }, [saved]);
  const number = new Intl.NumberFormat(lang === 'ar' ? 'ar-QA-u-nu-arab' : 'en', { useGrouping: false, maximumSignificantDigits: 21 });
  const { patient } = account;
  if (!patient) return null;
  const rows = [
    [copy.age, patient.ageYears === null ? null : number.format(patient.ageYears)],
    [copy.weight, patient.weightKg === null ? null : number.format(patient.weightKg)],
    [copy.sex, patient.sex ? copy[patient.sex] : null],
    [copy.city, copy.doha],
    [copy.pharmacy, account.pharmacies.find(({ id }) => id === patient.pharmacyId)?.name],
    [copy.photoHeading, account.keepPhotos ? copy.keepPhotos : copy.deletePhotos],
  ] as const;
  return <>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 ref={title} tabIndex={-1} className="text-title font-bold focus:outline-none">{shellCopy[lang].screens.profile}</h1>
      <Button variant="inverse" onClick={onEdit} className="border border-line text-body">
        <Pencil size={19} aria-hidden="true" className="shrink-0" />{copy.edit}
      </Button>
    </div>
    {saved && <p role="status" className="mt-3 text-body font-semibold text-green-ink">{copy.saved}</p>}
    {account.fake && <div className="mt-3"><DemoWarning lang={lang} /></div>}
    <dl className="mt-4 divide-y divide-line rounded-panel border border-line bg-surface px-4 text-body">
      {rows.map(([label, value]) => <div key={label} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-3">
        <dt className="text-muted-ink">{label}</dt>
        <dd className="min-w-0 wrap-anywhere font-semibold tabular-nums"><bdi>{value ?? copy.missing}</bdi></dd>
      </div>)}
    </dl>
  </>;
}
