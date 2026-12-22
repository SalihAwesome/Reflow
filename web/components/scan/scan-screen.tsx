'use client';

import Link from 'next/link';
import { ArrowRight, Camera, Check, FlaskConical, Search, TriangleAlert } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ChangeEvent } from 'react';
import type { CurrentMedicine } from '../../lib/console-review/model';
import { drugCatalog, type Drug } from '../../lib/contracts/drugs';
import { Message } from '../../lib/messages';
import { readBox } from '../../lib/reading';
import { readCode } from '../../lib/reading/barcode';
import { matchesDemoSelection } from '../../lib/reading/match-box';
import { productName, scanCopy } from '../../lib/reading/scan-copy';
import { shrinkPhoto } from '../../lib/reading/shrink-photo';
import { shellCopy } from '../../lib/shell/copy';
import { screenHref, type ShellLanguage } from '../../lib/shell/routes';
import { Button, buttonVariants } from '../ui/button';
import { ConfirmMedicine, scanInputClass, secondaryButton, typedField, type CameraEvidence, type Candidate, type PatientAnswer } from './confirm-medicine';

type ScanState =
  | { kind: 'capture' | 'reading' | 'confirmed' }
  | { kind: 'cache'; evidence?: CameraEvidence }
  | { kind: 'search'; error?: 'photoError' | 'unreadable'; evidence?: CameraEvidence }
  | { kind: 'review-photo'; evidence: CameraEvidence }
  | { kind: 'confirm'; candidate: Candidate };

function searchTerms(text: string) {
  return text.normalize('NFKC').toLowerCase().replaceAll('-', ' ').trim();
}

const unanswered = { value: null, reason: 'Patient did not supply this field' } as const;

// A patient with a plan changes the list they have. Starting empty would drop every medicine they do not scan again.
const catalogProduct = (medicine: CurrentMedicine) => drugCatalog.drugs.find(({ id }) => id === medicine.productId);

function answersFor(current: readonly CurrentMedicine[], fake: boolean): PatientAnswer[] {
  return current.flatMap((medicine) => {
    const { strength, timesPerDay } = medicine;
    const product = catalogProduct(medicine);
    if (!product) return [];
    const cached = fake && product.demo;
    return [{
      product, cached, source: cached ? 'cache' : 'manual', answer: 'yes', matched: matchesDemoSelection(product, fake), evidence: null,
      enteredStrength: strength ? typedField(strength, unanswered.reason) : unanswered,
      enteredFrequency: timesPerDay ? typedField(String(timesPerDay), unanswered.reason) : unanswered,
    } satisfies PatientAnswer];
  });
}

export function ScanScreen({ lang, cachedProductIds, patientId, fake, current = [] }: {
  lang: ShellLanguage; cachedProductIds: readonly string[]; patientId: string; fake: boolean; current?: readonly CurrentMedicine[];
}) {
  const [start] = useState(() => answersFor(current, fake));
  const notListed = current.filter((medicine) => !catalogProduct(medicine));
  const [state, setState] = useState<ScanState>({ kind: start.length > 0 ? 'confirmed' : 'capture' });
  const [query, setQuery] = useState('');
  const [answers, setAnswers] = useState<PatientAnswer[]>(start);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [reviewStrength, setReviewStrength] = useState('');
  const [reviewFrequency, setReviewFrequency] = useState('');
  const camera = useRef<HTMLInputElement>(null);
  const captureButton = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const scanId = useRef<string | null>(null);
  const cameraLabel = useId();
  const copy = scanCopy[lang];
  const { drugs } = drugCatalog;
  const cache = drugs.filter(({ id }) => cachedProductIds.includes(id));
  const term = searchTerms(query);
  const results = term ? drugs.filter((drug) => [productName(drug), drug.activeIngredient.value, drug.id]
    .some((name) => name !== null && searchTerms(name).includes(term))) : [];

  useEffect(() => {
    if (state.kind === 'search') search.current?.focus();
    if (state.kind === 'cache' || state.kind === 'confirmed' || state.kind === 'review-photo') heading.current?.focus();
    if (state.kind === 'capture' && answers.length > 0) captureButton.current?.focus();
  }, [state.kind, answers.length]);

  function openSearch(error?: 'photoError' | 'unreadable', evidence?: CameraEvidence) {
    setQuery('');
    setState({ kind: 'search', error, evidence });
  }

  async function capturePhoto(event: ChangeEvent<HTMLInputElement>) {
    const photo = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!photo) return;

    setState({ kind: 'reading' });
    try {
      const code = await readCode(photo).catch(() => null);
      const resized = await shrinkPhoto(photo);
      const barcode = code?.kind === 'code' ? code.gtin : null;
      const conflict = code?.kind === 'no-code' && code.reason === 'conflicting-gtins';
      const result = await readBox(resized, barcode, conflict);
      if (result.kind === 'matched') {
        const product = drugs.find(({ id }) => id === result.productId);
        if (product) {
          setState({ kind: 'confirm', candidate: { source: 'camera', product, photo: resized, receipt: result.receipt, matched: true } });
          return;
        }
      }
      openSearch('unreadable', result.kind === 'unconfirmed' ? { photo: resized, receipt: result.receipt } : undefined);
    } catch {
      openSearch('photoError');
    }
  }

  function recordAnswer(answer: PatientAnswer) {
    scanId.current = null;
    setAnswers((previous) => [...previous, answer]);
    setState({ kind: 'confirmed' });
  }

  function rejectCandidate(candidate: Candidate) {
    recordAnswer({
      product: candidate.product, source: candidate.source, answer: 'no', matched: false,
      cached: candidate.source === 'cache' || (candidate.source === 'camera' && candidate.fromCache === true),
      evidence: candidate.source === 'camera' ? candidate : null,
      enteredStrength: unanswered, enteredFrequency: unanswered,
    });
    openSearch();
  }

  async function continueToHealth() {
    if (saving) return;
    setSaveError(false);
    setSaving(true);
    try {
      scanId.current ??= crypto.randomUUID();
      const form = new FormData();
      form.set('selections', JSON.stringify({
        patientId, scanId: scanId.current, selections: answers.map((answer) => ({
          productId: answer.product?.id ?? null, source: answer.source, answer: answer.answer,
          strength: answer.enteredStrength.value, frequency: answer.enteredFrequency.value,
          receipt: answer.evidence?.receipt ?? null,
        })),
      }));
      answers.forEach(({ evidence }, index) => {
        if (evidence) form.set('photo-' + index, evidence.photo, 'box.jpg');
      });
      const saved = await fetch('/api/scan-medicines', { method: 'PUT', body: form });
      if (saved.ok) {
        window.location.assign(screenHref('health', lang));
        return;
      }
    } catch {
      // Keep the selections on screen so the patient can retry.
    }
    setSaveError(true);
    setSaving(false);
  }

  function removeAnswer(index: number) {
    scanId.current = null;
    setAnswers((previous) => previous.filter((_, answerIndex) => answerIndex !== index));
    if (answers.length === 1) {
      setState({ kind: 'capture' });
      requestAnimationFrame(() => captureButton.current?.focus());
    }
  }

  function productList(products: readonly Drug[], source: 'manual' | 'cache', evidence?: CameraEvidence) {
    return (
      <ul className="divide-y divide-line overflow-hidden rounded-control border border-line bg-surface">
        {products.map((product) => (
          <li key={product.id}>
            <button
              type="button"
              className="flex min-h-tap w-full touch-manipulation items-center justify-between gap-3 px-3 py-2 text-start text-body font-semibold hover:bg-brand-soft active:bg-brand-soft focus-visible:outline-offset-0"
              onClick={() => setState({
                kind: 'confirm', candidate: evidence
                  ? { source: 'camera', product, ...evidence, matched: false, fromCache: source === 'cache' }
                  : { source, product, matched: matchesDemoSelection(product, fake) },
              })}
            >
              <span className="min-w-0 wrap-anywhere">
                <bdi>{productName(product)}</bdi>
                {product.noSplit && (
                  <> <span className="block text-ui font-normal text-muted-ink">{copy.extendedRelease}</span></>
                )}
              </span>
              <ArrowRight className="directional-icon shrink-0 text-brand" size={19} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <div className="space-y-5">
      {state.kind !== 'confirm' && <h1 className="text-title font-bold">{start.length > 0
        ? <Message id="patient-plan.change-medicines" lang={lang} params={{}} /> : shellCopy[lang].screens.scan}</h1>}
      {notListed.length > 0 && <section className="space-y-2 rounded-panel bg-amber-surface p-4 text-body text-amber-ink">
        <p className="flex items-start gap-2">
          <TriangleAlert size={22} aria-hidden="true" className="mt-1 shrink-0" /><Message id="scan.not-listed" lang={lang} params={{}} />
        </p>
        <ul className="ms-5 list-disc font-semibold">{notListed.map(({ name }) => <li key={name}><bdi>{name}</bdi></li>)}</ul>
      </section>}
      <input ref={camera} type="file" accept="image/*" capture="environment" aria-label={copy.takePhoto}
        hidden onChange={capturePhoto} />

      {state.kind === 'capture' && (
        <section className="space-y-4 rounded-panel border border-line bg-surface p-5">
          <div className="flex items-center gap-4">
            <div className="grid size-16 shrink-0 place-items-center rounded-panel bg-brand-soft text-brand-deep">
              <Camera size={32} aria-hidden="true" />
            </div>
            <p className="min-w-0 text-body font-semibold">{copy.intro}</p>
          </div>
          <p id={cameraLabel} className="text-body text-muted-ink"><Message id="readBox.photoFront" lang={lang} params={{}} /></p>
          <Button ref={captureButton} className="w-full text-body" aria-describedby={cameraLabel} onClick={() => camera.current?.click()}>
            {copy.takePhoto}
          </Button>
          <Button className={`${secondaryButton} w-full`} onClick={() => openSearch()}>
            <Search size={20} aria-hidden="true" />{copy.search}
          </Button>
        </section>
      )}

      {state.kind === 'reading' && (
        <p role="status" className="rounded-panel border border-line bg-surface p-5 text-body">{copy.reading}</p>
      )}

      {state.kind === 'search' && (
        <section className="space-y-3" aria-label={copy.searchTitle}>
          <h2 className="text-section font-bold">{copy.searchTitle}</h2>
          {state.error && (
            <p role="alert" className="rounded-control bg-amber-surface p-3 text-body text-amber-ink">
              <Message id={`scan.${state.error}`} lang={lang} params={{}} />
            </p>
          )}
          {state.evidence && (
            <Button className={secondaryButton} onClick={() => {
              if (!state.evidence) return;
              setReviewStrength('');
              setReviewFrequency('');
              setState({ kind: 'review-photo', evidence: state.evidence });
            }}>
              <TriangleAlert size={20} aria-hidden="true" />
              <Message id="scan.sendForReview" lang={lang} params={{}} />
            </Button>
          )}
          <label className="block text-body font-semibold" htmlFor={`${cameraLabel}-search`}>{copy.searchLabel}</label>
          <input ref={search} id={`${cameraLabel}-search`} type="search" dir="auto" autoComplete="off"
            className={scanInputClass} value={query} onChange={(event) => setQuery(event.target.value)} />
          {!term && <p className="text-body text-muted-ink">{copy.searchHint}</p>}
          {term && (results.length ? productList(results, 'manual', state.evidence) : (
            <p role="status" className="text-body text-muted-ink"><Message id="scan.noResults" lang={lang} params={{}} /></p>
          ))}
          <Button className={secondaryButton} onClick={() => camera.current?.click()}>
            <Camera size={20} aria-hidden="true" />{copy.tryPhoto}
          </Button>
        </section>
      )}

      {(state.kind === 'capture' || state.kind === 'search') && cache.length > 0 && (
        <Button className={`${secondaryButton} w-full`} onClick={() => setState({
          kind: 'cache', evidence: state.kind === 'search' ? state.evidence : undefined,
        })}>
          <FlaskConical size={20} aria-hidden="true" />{copy.useCache}
        </Button>
      )}

      {state.kind === 'cache' && (
        <section className="space-y-3">
          <h2 ref={heading} tabIndex={-1} className="text-section font-bold">{copy.cacheTitle}</h2>
          {productList(cache, 'cache', state.evidence)}
          <Button className={secondaryButton} onClick={() => openSearch(state.evidence ? 'unreadable' : undefined, state.evidence)}>
            <Search size={20} aria-hidden="true" />{copy.search}
          </Button>
        </section>
      )}

      {state.kind === 'confirm' && (
        <ConfirmMedicine lang={lang} candidate={state.candidate} onConfirm={recordAnswer} onReject={() => rejectCandidate(state.candidate)} />
      )}

      {state.kind === 'review-photo' && (
        <section className="space-y-4">
          <h2 ref={heading} tabIndex={-1} className="text-section font-bold"><Message id="scan.unconfirmed" lang={lang} params={{}} /></h2>
          <p className="text-body text-muted-ink">{copy.details}</p>
          <label className="block space-y-1 text-body font-semibold">
            <span>{copy.strength}</span>
            <input className={scanInputClass} dir="auto" maxLength={200} value={reviewStrength}
              onChange={(event) => setReviewStrength(event.target.value)} />
          </label>
          <label className="block space-y-1 text-body font-semibold">
            <span>{copy.frequency}</span>
            <input className={scanInputClass} dir="auto" inputMode="numeric" maxLength={200} value={reviewFrequency}
              onChange={(event) => setReviewFrequency(event.target.value)} />
          </label>
          <Button className="w-full gap-2 text-body" onClick={() => recordAnswer({
            product: null, source: 'camera', answer: 'unreadable', matched: false, cached: false, evidence: state.evidence,
            enteredStrength: typedField(reviewStrength, unanswered.reason),
            enteredFrequency: typedField(reviewFrequency, unanswered.reason),
          })}>
            <Message id="scan.sendForReview" lang={lang} params={{}} />
          </Button>
          <Button className={secondaryButton} onClick={() => openSearch('unreadable', state.evidence)}>
            <Search size={20} aria-hidden="true" />{copy.search}
          </Button>
        </section>
      )}

      {state.kind === 'confirmed' && (
        <section className="space-y-4">
          <h2 ref={heading} tabIndex={-1} className="text-section font-bold">
            <Message id={start.length > 0 ? 'scan.your-medicines' : 'scan.savedMedicines'} lang={lang} params={{}} />
          </h2>
          {start.length > 0 && <p className="text-body text-muted-ink"><Message id="scan.current-list" lang={lang} params={{}} /></p>}
          <ul className="divide-y divide-line rounded-panel border border-line bg-surface">
            {answers.map(({ product, cached, answer, matched, enteredStrength, enteredFrequency }, index) => (
              <li key={index} className="flex flex-wrap items-start gap-3 p-4">
                {answer === 'yes' && matched
                  ? <Check size={22} aria-hidden="true" className="mt-1 shrink-0 text-brand" />
                  : <TriangleAlert size={22} aria-hidden="true" className="mt-1 shrink-0 text-amber-ink" />}
                <div className="min-w-0 flex-1 basis-48 space-y-1">
                  <p className="wrap-anywhere text-body font-semibold">
                    {product && answer === 'yes' ? <bdi>{productName(product)}</bdi> : <Message id="scan.unconfirmed" lang={lang} params={{}} />}
                  </p>
                  {product && answer === 'yes' && !matched && <p className="text-body text-amber-ink">
                    <Message id="scan.unconfirmed" lang={lang} params={{}} />
                  </p>}
                  {cached && <p className="text-ui text-fake-ink">{copy.cached}</p>}
                  {([[copy.strengthLabel, enteredStrength], [copy.frequencyLabel, enteredFrequency]] as const).map(([label, field]) => field.value !== null && (
                    <p key={label} className="wrap-anywhere text-body">
                      <span className="text-muted-ink">{label}:</span> <bdi>{field.value}</bdi>
                    </p>
                  ))}
                </div>
                <Button className={`${secondaryButton} ms-auto`} aria-label={product && answer === 'yes' ? `${copy.remove} (${productName(product)})` : copy.remove}
                  disabled={saving} onClick={() => removeAnswer(index)}>{copy.remove}</Button>
              </li>
            ))}
          </ul>
          {saveError && (
            <p role="alert" className="text-body text-red-ink"><Message id="intake.scanError" lang={lang} params={{}} /></p>
          )}
          <Link href={screenHref('health', lang)} prefetch={false} aria-disabled={saving}
            onClick={(event) => { event.preventDefault(); void continueToHealth(); }}
            className={buttonVariants({ className: 'w-full gap-2 text-body' })}>
            {saving ? <Message id="intake.savingScan" lang={lang} params={{}} /> : copy.continue}
            <ArrowRight className="directional-icon shrink-0" size={20} aria-hidden="true" />
          </Link>
          <Button className={`${secondaryButton} w-full`} disabled={saving} onClick={() => setState({ kind: 'capture' })}>
            <Camera size={20} aria-hidden="true" />{copy.addAnother}
          </Button>
        </section>
      )}

      {(state.kind === 'capture' || state.kind === 'search' || state.kind === 'cache') && answers.length > 0 && (
        <Button className={`${secondaryButton} w-full`} onClick={() => setState({ kind: 'confirmed' })}>
          {copy.reviewAdded}
        </Button>
      )}
    </div>
  );
}
