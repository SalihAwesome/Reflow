'use client';

import Link from 'next/link';
import { ArrowRight, Camera, Check, FlaskConical, LoaderCircle, Search, TriangleAlert } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ChangeEvent } from 'react';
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
import {
  BoxThumb, ConfirmMedicine, scanInputClass, scanLabelClass, typedField, type CameraEvidence, type Candidate, type PatientAnswer,
} from './confirm-medicine';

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

export function ScanScreen({ lang, cachedProductIds, patientId, fake }: {
  lang: ShellLanguage; cachedProductIds: readonly string[]; patientId: string; fake: boolean;
}) {
  const [state, setState] = useState<ScanState>({ kind: 'capture' });
  const [query, setQuery] = useState('');
  const [answers, setAnswers] = useState<PatientAnswer[]>([]);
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
      <ul className="divide-y divide-line overflow-hidden rounded-panel border border-line bg-surface">
        {products.map((product) => (
          <li key={product.id}>
            <button
              type="button"
              className="flex min-h-tap w-full touch-manipulation items-center gap-3 px-4 py-3 text-start text-body font-semibold hover:bg-brand-soft active:bg-brand-soft focus-visible:outline-offset-0"
              onClick={() => setState({
                kind: 'confirm', candidate: evidence
                  ? { source: 'camera', product, ...evidence, matched: false, fromCache: source === 'cache' }
                  : { source, product, matched: matchesDemoSelection(product, fake) },
              })}
            >
              <BoxThumb product={product} photo={null} />
              <span className="min-w-0 grow wrap-anywhere">
                <bdi>{productName(product)}</bdi>
                {product.noSplit && (
                  <> <span className="block text-ui font-normal text-muted-ink">{copy.extendedRelease}</span></>
                )}
              </span>
              <ArrowRight className="directional-icon shrink-0 text-brand" size={20} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <div className="space-y-5">
      {state.kind !== 'confirm' && <h1 className="text-title font-semibold">{shellCopy[lang].screens.scan[0]}</h1>}
      <input ref={camera} type="file" accept="image/*" capture="environment" aria-label={copy.takePhoto}
        hidden onChange={capturePhoto} />

      {state.kind === 'capture' && (
        <section className="space-y-3">
          <p className="text-body font-semibold">{copy.intro}</p>
          <button ref={captureButton} type="button" aria-describedby={cameraLabel} onClick={() => camera.current?.click()}
            className="press-feedback relative flex aspect-4/3 w-full touch-manipulation flex-col items-center justify-center gap-4 rounded-panel border border-line-strong bg-paper px-5 text-section font-semibold text-ink hover:border-brand hover:bg-brand-soft active:bg-brand-soft">
            <ViewfinderCorners />
            <span className="grid size-16 place-items-center rounded-panel bg-brand text-paper shadow-lift">
              <Camera size={30} aria-hidden="true" />
            </span>
            <span className="font-display">{copy.takePhoto}</span>
          </button>
          <p id={cameraLabel} className="text-ui text-muted-ink"><Message id="readBox.photoFront" lang={lang} params={{}} /></p>
          <Button variant="outline" className="w-full text-body" onClick={() => openSearch()}>
            <Search size={20} aria-hidden="true" />{copy.search}
          </Button>
        </section>
      )}

      {state.kind === 'reading' && (
        <div className="relative grid aspect-4/3 w-full place-items-center rounded-panel border border-line bg-surface px-5">
          <ViewfinderCorners />
          <p role="status" className="flex flex-col items-center gap-4 text-center text-body font-semibold">
            <LoaderCircle size={32} aria-hidden="true" className="text-brand motion-safe:animate-spin" />
            {copy.reading}
          </p>
        </div>
      )}

      {state.kind === 'search' && (
        <section className="space-y-4" aria-label={copy.searchTitle}>
          <h2 className="text-section font-semibold">{copy.searchTitle}</h2>
          {state.error && (
            <p role="alert" className="flex items-start gap-2 rounded-control bg-amber-surface px-3 py-2 text-body text-amber-ink">
              <TriangleAlert size={20} aria-hidden="true" className="mt-1 shrink-0" />
              <Message id={`scan.${state.error}`} lang={lang} params={{}} />
            </p>
          )}
          {state.evidence && (
            <Button variant="outline" className="w-full text-body" onClick={() => {
              if (!state.evidence) return;
              setReviewStrength('');
              setReviewFrequency('');
              setState({ kind: 'review-photo', evidence: state.evidence });
            }}>
              <TriangleAlert size={20} aria-hidden="true" />
              <Message id="scan.sendForReview" lang={lang} params={{}} />
            </Button>
          )}
          <div className="grid gap-1.5">
            <label className="text-ui font-semibold" htmlFor={`${cameraLabel}-search`}>{copy.searchLabel}</label>
            <input ref={search} id={`${cameraLabel}-search`} type="search" dir="auto" autoComplete="off"
              className={scanInputClass} value={query} onChange={(event) => setQuery(event.target.value)} />
          </div>
          {!term && <p className="text-body text-muted-ink">{copy.searchHint}</p>}
          {term && (results.length ? productList(results, 'manual', state.evidence) : (
            <p role="status" className="rounded-panel border border-line bg-surface px-4 py-3 text-body text-muted-ink">
              <Message id="scan.noResults" lang={lang} params={{}} />
            </p>
          ))}
          <Button variant="outline" className="w-full text-body" onClick={() => camera.current?.click()}>
            <Camera size={20} aria-hidden="true" />{copy.tryPhoto}
          </Button>
        </section>
      )}

      {(state.kind === 'capture' || state.kind === 'search') && cache.length > 0 && (
        <Button variant="outline" className="w-full text-body" onClick={() => setState({
          kind: 'cache', evidence: state.kind === 'search' ? state.evidence : undefined,
        })}>
          <FlaskConical size={20} aria-hidden="true" />{copy.useCache}
        </Button>
      )}

      {state.kind === 'cache' && (
        <section className="space-y-4">
          <h2 ref={heading} tabIndex={-1} className="text-section font-semibold">{copy.cacheTitle}</h2>
          {productList(cache, 'cache', state.evidence)}
          <Button variant="outline" className="w-full text-body" onClick={() => openSearch(state.evidence ? 'unreadable' : undefined, state.evidence)}>
            <Search size={20} aria-hidden="true" />{copy.search}
          </Button>
        </section>
      )}

      {state.kind === 'confirm' && (
        <ConfirmMedicine lang={lang} candidate={state.candidate} onConfirm={recordAnswer} onReject={() => rejectCandidate(state.candidate)} />
      )}

      {state.kind === 'review-photo' && (
        <section className="space-y-4">
          <h2 ref={heading} tabIndex={-1} className="text-section font-semibold"><Message id="scan.unconfirmed" lang={lang} params={{}} /></h2>
          <p className="text-body text-muted-ink">{copy.details}</p>
          <label className={scanLabelClass}>
            <span>{copy.strength}</span>
            <input className={scanInputClass} dir="auto" maxLength={200} value={reviewStrength}
              onChange={(event) => setReviewStrength(event.target.value)} />
          </label>
          <label className={scanLabelClass}>
            <span>{copy.frequency}</span>
            <input className={scanInputClass} dir="auto" inputMode="numeric" maxLength={200} value={reviewFrequency}
              onChange={(event) => setReviewFrequency(event.target.value)} />
          </label>
          <div className="grid gap-2 pt-2">
            <Button className="w-full gap-2 text-body" onClick={() => recordAnswer({
              product: null, source: 'camera', answer: 'unreadable', matched: false, cached: false, evidence: state.evidence,
              enteredStrength: typedField(reviewStrength, unanswered.reason),
              enteredFrequency: typedField(reviewFrequency, unanswered.reason),
            })}>
              <Message id="scan.sendForReview" lang={lang} params={{}} />
            </Button>
            <Button variant="outline" className="w-full text-body" onClick={() => openSearch('unreadable', state.evidence)}>
              <Search size={20} aria-hidden="true" />{copy.search}
            </Button>
          </div>
        </section>
      )}

      {state.kind === 'confirmed' && (
        <section className="space-y-4">
          <h2 ref={heading} tabIndex={-1} className="text-section font-semibold">
            <Message id="scan.savedMedicines" lang={lang} params={{}} />
          </h2>
          <ul className="divide-y divide-line overflow-hidden rounded-panel border border-line bg-surface">
            {answers.map(({ product, cached, answer, matched, evidence, enteredStrength, enteredFrequency }, index) => (
              <li key={index} className="flex items-start gap-3 px-4 py-3">
                <span className="relative shrink-0">
                  <BoxThumb product={answer === 'yes' ? product : null} photo={evidence?.photo ?? null} />
                  <span className="absolute -bottom-1.5 -end-1.5 grid size-6 place-items-center rounded-pill border border-line bg-paper">
                    {answer === 'yes' && matched
                      ? <Check size={15} aria-hidden="true" className="text-green-ink" />
                      : <TriangleAlert size={15} aria-hidden="true" className="text-amber-ink" />}
                  </span>
                </span>
                <div className="min-w-0 flex-1">
                  <bdi className="block wrap-anywhere text-body font-semibold">
                    {product && answer === 'yes' ? productName(product) : <Message id="scan.unconfirmed" lang={lang} params={{}} />}
                  </bdi>
                  {product && answer === 'yes' && !matched && <p className="text-ui text-amber-ink">
                    <Message id="scan.unconfirmed" lang={lang} params={{}} />
                  </p>}
                  {cached && <p className="text-ui text-fake-ink">{copy.cached}</p>}
                  {[enteredStrength, enteredFrequency].map((field, fieldIndex) => field.value !== null && (
                    <p key={fieldIndex} className="wrap-anywhere text-ui">
                      <bdi>{field.value}</bdi> <span className="text-muted-ink">{copy.patientEntered}</span>
                    </p>
                  ))}
                </div>
                <Button variant="outline" className="shrink-0 px-3 text-ui"
                  aria-label={product && answer === 'yes' ? `${copy.remove} (${productName(product)})` : copy.remove}
                  disabled={saving} onClick={() => removeAnswer(index)}>{copy.remove}</Button>
              </li>
            ))}
          </ul>
          {saveError && (
            <p role="alert" className="text-body text-red-ink"><Message id="intake.scanError" lang={lang} params={{}} /></p>
          )}
          <div className="grid gap-2 pt-2">
            <Link href={screenHref('health', lang)} prefetch={false} aria-disabled={saving}
              onClick={(event) => { event.preventDefault(); void continueToHealth(); }}
              className={buttonVariants({ className: 'w-full justify-between gap-2 text-body aria-disabled:cursor-wait aria-disabled:opacity-50' })}>
              {saving ? <Message id="intake.savingScan" lang={lang} params={{}} /> : copy.continue}
              <ArrowRight className="directional-icon shrink-0" size={20} aria-hidden="true" />
            </Link>
            <Button variant="outline" className="w-full text-body" disabled={saving} onClick={() => setState({ kind: 'capture' })}>
              <Camera size={20} aria-hidden="true" />{copy.addAnother}
            </Button>
          </div>
        </section>
      )}

      {(state.kind === 'capture' || state.kind === 'search' || state.kind === 'cache') && answers.length > 0 && (
        <Button variant="outline" className="w-full text-body" onClick={() => setState({ kind: 'confirmed' })}>
          {copy.reviewAdded}
        </Button>
      )}
    </div>
  );
}

function ViewfinderCorners() {
  const corner = 'absolute size-7 border-brand';
  return <span aria-hidden="true">
    <span className={corner + ' start-4 top-4 rounded-ss-control border-s-2 border-t-2'} />
    <span className={corner + ' end-4 top-4 rounded-se-control border-e-2 border-t-2'} />
    <span className={corner + ' bottom-4 start-4 rounded-es-control border-b-2 border-s-2'} />
    <span className={corner + ' bottom-4 end-4 rounded-ee-control border-b-2 border-e-2'} />
  </span>;
}
