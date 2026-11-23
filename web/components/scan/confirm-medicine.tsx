import Image from 'next/image';
import { Check, FlaskConical, ImageOff, TriangleAlert } from 'lucide-react';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { Missing } from '../../lib/contracts';
import type { Drug } from '../../lib/contracts/drugs';
import type { Medicine } from '../../lib/contracts/model';
import { Message } from '../../lib/messages';
import { scanCopy } from '../../lib/reading/scan-copy';
import type { ShellLanguage } from '../../lib/shell/routes';
import { Button } from '../ui/button';

export type Candidate = { product: Drug } & (
  | { source: 'manual' | 'cache' }
  | { source: 'camera'; photo: Blob; fake: boolean; medicine: Medicine }
);

type PatientField = { value: string; source: 'patient-entered' } | Missing;
export type PatientAnswer = {
  product: Drug;
  source: 'manual' | 'cache' | 'camera' | 'simulation';
  enteredStrength: PatientField;
  enteredFrequency: PatientField;
};

export const scanInputClass = 'min-h-tap w-full rounded-control border border-line bg-surface px-3 py-2 text-start text-body text-ink';
export const secondaryButton = 'min-w-tap gap-2 border border-line bg-surface text-body text-brand-deep hover:bg-brand-soft active:bg-brand-soft';

export function productName(product: Drug) {
  const ingredient = product.activeIngredient.value;
  return product.brand.value ?? (ingredient ? ingredient.charAt(0).toUpperCase() + ingredient.slice(1) : product.id);
}

function typedField(value: string, reason: string): PatientField {
  const trimmed = value.trim();
  return trimmed ? { value: trimmed, source: 'patient-entered' } : { value: null, reason };
}

function BoxPhoto({ candidate, lang }: { candidate: Candidate; lang: ShellLanguage }) {
  const copy = scanCopy[lang];
  const photo = candidate.source === 'camera' ? candidate.photo : null;
  const [catalogFailed, setCatalogFailed] = useState(false);
  const [captureFailed, setCaptureFailed] = useState(false);
  const preview = useCallback((element: HTMLImageElement | null) => {
    if (!element || !photo) return;
    const url = URL.createObjectURL(photo);
    element.src = url;
    return () => URL.revokeObjectURL(url);
  }, [photo]);
  const className = 'max-h-56 w-full rounded-control bg-brand-soft object-contain';

  if (!catalogFailed && candidate.product.photo.value) {
    return <Image src={candidate.product.photo.value} alt={copy.productPhoto} width={320} height={160}
      className={className} unoptimized onError={() => setCatalogFailed(true)} />;
  }
  if (!captureFailed && photo) {
    // The browser owns the object URL and releases it when this preview unmounts.
    // eslint-disable-next-line @next/next/no-img-element
    return <img ref={preview} alt={copy.capturedPhoto} className={className} onError={() => setCaptureFailed(true)} />;
  }
  return (
    <p className="flex items-center gap-2 rounded-control bg-canvas p-3 text-ui text-muted-ink">
      <ImageOff size={20} aria-hidden="true" className="shrink-0" />{copy.noPhoto}
    </p>
  );
}

export function ConfirmMedicine({ candidate, lang, onConfirm, onReject }: {
  candidate: Candidate;
  lang: ShellLanguage;
  onConfirm: (answer: PatientAnswer) => void;
  onReject: () => void;
}) {
  const copy = scanCopy[lang];
  const { product } = candidate;
  const heading = useRef<HTMLHeadingElement>(null);
  const fieldsId = useId();
  const [strength, setStrength] = useState('');
  const [frequency, setFrequency] = useState('');
  const printedStrength = product.strength.value;
  const knownStrength = candidate.source === 'camera' ? candidate.medicine.strength : null;
  const shownStrength = candidate.source === 'camera'
    ? (typeof knownStrength === 'string' ? knownStrength : null)
    : (printedStrength && `${new Intl.NumberFormat(lang).format(printedStrength.amount)} ${printedStrength.unit}`);
  const knownFrequency = candidate.source === 'camera' && 'timesPerDay' in candidate.medicine.frequency
    ? candidate.medicine.frequency : null;
  const badge = candidate.source === 'cache' ? copy.cached
    : candidate.source === 'camera' && candidate.fake ? copy.simulated : null;
  const handling: string[] = product.noSplit ? [copy.extendedRelease] : [];
  for (const key of ['insulinPen', 'inhaler', 'patch', 'eyeDrops', 'injection'] as const) {
    if (product.specialHandling[key].value === true) handling.push(copy[key]);
  }

  useEffect(() => { heading.current?.focus(); }, []);

  function confirm() {
    onConfirm({
      product,
      source: candidate.source === 'camera' && candidate.fake ? 'simulation' : candidate.source,
      enteredStrength: typedField(strength, shownStrength ? 'Strength was available without patient entry' : 'Patient left strength blank'),
      enteredFrequency: typedField(frequency, knownFrequency ? 'Frequency was available without patient entry' : 'Patient left frequency blank'),
    });
  }

  return (
    <section className="space-y-4">
      <h1 ref={heading} tabIndex={-1} className="text-title font-bold">{copy.question}</h1>
      <div className="space-y-3 rounded-panel border border-line bg-surface p-4">
        {badge && (
          <p className="flex w-fit items-center gap-2 rounded-control bg-fake-surface px-3 py-2 text-ui font-semibold text-fake-ink">
            <FlaskConical size={19} aria-hidden="true" className="shrink-0" />{badge}
          </p>
        )}
        <p className="wrap-anywhere text-section font-bold"><bdi>{productName(product)}</bdi></p>
        {shownStrength && <p className="wrap-anywhere text-body"><bdi>{shownStrength}</bdi></p>}
        <BoxPhoto candidate={candidate} lang={lang} />
        {handling.length > 0 && (
          <ul className="flex flex-wrap gap-2">
            {handling.map((label) => (
              <li key={label} className="flex items-center gap-2 rounded-control bg-amber-surface px-3 py-1 text-ui text-amber-ink">
                <TriangleAlert size={18} aria-hidden="true" className="shrink-0" />{label}
              </li>
            ))}
          </ul>
        )}
      </div>
      <Button className={`${secondaryButton} w-full`} onClick={onReject}>{copy.reject}</Button>
      <div className="space-y-4">
        {(!shownStrength || !knownFrequency) && (
          <div className="space-y-3">
            <p id={fieldsId} className="text-body text-muted-ink">{copy.details}</p>
            {!shownStrength && (
              <label className="block space-y-1 text-body font-semibold">
                <span>{copy.strength}</span>
                <input aria-describedby={fieldsId} className={scanInputClass} dir="auto" value={strength}
                  onChange={(event) => setStrength(event.target.value)} />
              </label>
            )}
            {!knownFrequency && (
              <label className="block space-y-1 text-body font-semibold">
                <span>{copy.frequency}</span>
                <input aria-describedby={fieldsId} className={scanInputClass} dir="auto" value={frequency}
                  onChange={(event) => setFrequency(event.target.value)} />
              </label>
            )}
            <p className="text-body text-muted-ink"><Message id="scan.pharmacistReview" lang={lang} params={{}} /></p>
          </div>
        )}
        <Button className="w-full gap-2 text-body" onClick={confirm}><Check size={20} aria-hidden="true" />{copy.confirm}</Button>
      </div>
    </section>
  );
}
