import Image from 'next/image';
import { Check, FlaskConical, ImageOff, Package, TriangleAlert } from 'lucide-react';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { Missing } from '../../lib/contracts';
import type { Drug } from '../../lib/contracts/drugs';
import { Message } from '../../lib/messages';
import { productName, scanCopy } from '../../lib/reading/scan-copy';
import type { ShellLanguage } from '../../lib/shell/routes';
import { Button } from '../ui/button';

export type Candidate = { product: Drug; matched: boolean } & (
  | { source: 'manual' | 'cache' }
  | ({ source: 'camera'; fromCache?: boolean } & CameraEvidence)
);
export type CameraEvidence = { photo: Blob; receipt: string };

export type PatientField = { value: string; source: 'patient-entered' } | Missing;
export type PatientAnswer = {
  product: Drug | null;
  source: Candidate['source'];
  answer: 'yes' | 'no' | 'unreadable';
  matched: boolean;
  cached: boolean;
  evidence: CameraEvidence | null;
  enteredStrength: PatientField;
  enteredFrequency: PatientField;
};

export const scanInputClass = 'min-h-tap w-full rounded-control border border-line-strong bg-paper px-3 py-2 text-start text-body font-normal text-ink hover:border-brand';
export const scanLabelClass = 'grid gap-1.5 text-ui font-semibold';

export function typedField(value: string, reason: string): PatientField {
  const trimmed = value.trim();
  return trimmed ? { value: trimmed, source: 'patient-entered' } : { value: null, reason };
}

function catalogSrc(product: Drug | null) {
  const photo = product?.photo.value;
  if (!photo) return null;
  return /^[^/\\]+\.jpe?g$/i.test(photo) ? `/boxes/${encodeURIComponent(photo)}` : photo;
}

function usePhotoUrl(photo: Blob | null) {
  return useCallback((element: HTMLImageElement | null) => {
    if (!element || !photo) return;
    const url = URL.createObjectURL(photo);
    element.src = url;
    return () => URL.revokeObjectURL(url);
  }, [photo]);
}

export function BoxThumb({ product, photo }: { product: Drug | null; photo: Blob | null }) {
  const [catalogFailed, setCatalogFailed] = useState(false);
  const [captureFailed, setCaptureFailed] = useState(false);
  const preview = usePhotoUrl(photo);
  const className = 'size-12 shrink-0 rounded-control border border-line bg-paper object-contain';
  const src = catalogSrc(product);
  if (!catalogFailed && src) {
    return <Image src={src} alt="" width={48} height={48} className={className} unoptimized onError={() => setCatalogFailed(true)} />;
  }
  if (!captureFailed && photo) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img ref={preview} alt="" className={className} onError={() => setCaptureFailed(true)} />;
  }
  return <span className="grid size-12 shrink-0 place-items-center rounded-control border border-line bg-canvas text-muted-ink">
    <Package size={22} strokeWidth={1.75} aria-hidden="true" />
  </span>;
}

function BoxPhoto({ candidate, lang }: { candidate: Candidate; lang: ShellLanguage }) {
  const copy = scanCopy[lang];
  const photo = candidate.source === 'camera' ? candidate.photo : null;
  const [catalogFailed, setCatalogFailed] = useState(false);
  const [captureFailed, setCaptureFailed] = useState(false);
  const preview = usePhotoUrl(photo);
  const className = 'max-h-48 w-full object-contain';

  const src = catalogSrc(candidate.product);
  if (!catalogFailed && src) {
    return <Image src={src} alt={copy.productPhoto} width={320} height={160}
      className={className} unoptimized onError={() => setCatalogFailed(true)} />;
  }
  if (!captureFailed && photo) {
    // The browser owns the object URL and releases it when this preview unmounts.
    // eslint-disable-next-line @next/next/no-img-element
    return <img ref={preview} alt={copy.capturedPhoto} className={className} onError={() => setCaptureFailed(true)} />;
  }
  return (
    <p className="flex items-center gap-2 text-ui text-muted-ink">
      <ImageOff size={20} strokeWidth={1.75} aria-hidden="true" className="shrink-0" />{copy.noPhoto}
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
  const shownStrength = printedStrength && `${new Intl.NumberFormat(lang).format(printedStrength.amount)} ${printedStrength.unit}`;
  const cached = candidate.source === 'cache' || (candidate.source === 'camera' && candidate.fromCache === true);
  const badge = cached ? copy.cached : null;
  const handling: string[] = product.noSplit ? [copy.extendedRelease] : [];
  for (const key of ['insulinPen', 'inhaler', 'patch', 'eyeDrops', 'injection'] as const) {
    if (product.specialHandling[key].value === true) handling.push(copy[key]);
  }

  useEffect(() => { heading.current?.focus(); }, []);

  function confirm() {
    onConfirm({
      product,
      source: candidate.source,
      answer: 'yes',
      matched: candidate.matched,
      cached,
      evidence: candidate.source === 'camera' ? { photo: candidate.photo, receipt: candidate.receipt } : null,
      enteredStrength: typedField(strength, shownStrength ? 'Strength was available without patient entry' : 'Patient left strength blank'),
      enteredFrequency: typedField(frequency, 'Patient left frequency blank'),
    });
  }

  return (
    <section>
      <h1 ref={heading} tabIndex={-1} className="text-title font-semibold">{copy.question}</h1>
      <div className="mt-4 overflow-hidden rounded-panel border border-line bg-surface shadow-lift">
        <div className="grid min-h-24 place-items-center border-b border-line bg-paper p-3">
          <BoxPhoto candidate={candidate} lang={lang} />
        </div>
        <div className="space-y-2 px-4 py-3">
          {badge && (
            <p className="flex w-fit items-center gap-1 rounded-pill bg-fake-surface px-2 py-1 text-caption font-semibold text-fake-ink">
              <FlaskConical size={15} aria-hidden="true" className="shrink-0" />{badge}
            </p>
          )}
          <div>
            <p className="wrap-anywhere font-display text-section font-semibold"><bdi>{productName(product)}</bdi></p>
            {shownStrength && <p className="board-figures wrap-anywhere text-body text-muted-ink"><bdi>{shownStrength}</bdi></p>}
          </div>
          {handling.length > 0 && (
            <ul className="flex flex-wrap gap-2 pt-1">
              {handling.map((label) => (
                <li key={label} className="flex items-center gap-1.5 rounded-pill bg-amber-surface px-3 py-1 text-ui text-amber-ink">
                  <TriangleAlert size={16} aria-hidden="true" className="shrink-0" />{label}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      <div className="mt-6 space-y-4">
        <p id={fieldsId} className="text-body text-muted-ink">{copy.details}</p>
        {!shownStrength && (
          <label className={scanLabelClass}>
            <span>{copy.strength}</span>
            <input aria-describedby={fieldsId} className={scanInputClass} dir="auto" value={strength} maxLength={200}
              onChange={(event) => setStrength(event.target.value)} />
          </label>
        )}
        <label className={scanLabelClass}>
          <span>{copy.frequency}</span>
          <input aria-describedby={fieldsId} className={scanInputClass} dir="auto" inputMode="numeric"
            value={frequency} maxLength={200} onChange={(event) => setFrequency(event.target.value)} />
        </label>
        <p className="text-body text-muted-ink"><Message id="scan.pharmacistReview" lang={lang} params={{}} /></p>
      </div>
      <div className="mt-6 grid gap-2">
        <Button className="w-full gap-2 text-body" onClick={confirm}><Check size={20} aria-hidden="true" />{copy.confirm}</Button>
        <Button variant="outline" className="w-full text-body" onClick={onReject}>{copy.reject}</Button>
      </div>
    </section>
  );
}
