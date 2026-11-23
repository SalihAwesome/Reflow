'use client';

import Link from 'next/link';
import { ArrowRight, Camera, Check, FlaskConical, Search } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ChangeEvent } from 'react';
import { drugCatalog, type Drug } from '../../lib/contracts/drugs';
import { Message } from '../../lib/messages';
import { saveScanSelection } from '../../lib/intake/actions';
import { readBox } from '../../lib/reading';
import { productName, scanCopy } from '../../lib/reading/scan-copy';
import { shrinkPhoto } from '../../lib/reading/shrink-photo';
import { shellCopy } from '../../lib/shell/copy';
import { screenHref, type ShellLanguage } from '../../lib/shell/routes';
import { Button, buttonVariants } from '../ui/button';
import { ConfirmMedicine, scanInputClass, secondaryButton, type Candidate, type PatientAnswer } from './confirm-medicine';

type ScanState =
  | { kind: 'capture' | 'reading' | 'cache' | 'confirmed' }
  | { kind: 'search'; error?: 'photoError' | 'unreadable' }
  | { kind: 'confirm'; candidate: Candidate };

function searchTerms(text: string) {
  return text.normalize('NFKC').toLowerCase().replaceAll('-', ' ').trim();
}

export function ScanScreen({ lang, cachedProductIds, patientId }: {
  lang: ShellLanguage; cachedProductIds: readonly string[]; patientId: string;
}) {
  const [state, setState] = useState<ScanState>({ kind: 'capture' });
  const [query, setQuery] = useState('');
  const [answers, setAnswers] = useState<PatientAnswer[]>([]);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const camera = useRef<HTMLInputElement>(null);
  const captureButton = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const cameraLabel = useId();
  const copy = scanCopy[lang];
  const { drugs } = drugCatalog;
  const cache = drugs.filter(({ id }) => cachedProductIds.includes(id));
  const term = searchTerms(query);
  const results = term ? drugs.filter((drug) => [productName(drug), drug.activeIngredient.value, drug.id]
    .some((name) => name !== null && searchTerms(name).includes(term))) : [];

  useEffect(() => {
    if (state.kind === 'search') search.current?.focus();
    if (state.kind === 'cache' || state.kind === 'confirmed') heading.current?.focus();
    if (state.kind === 'capture' && answers.length > 0) captureButton.current?.focus();
  }, [state.kind, answers.length]);

  function openSearch(error?: 'photoError' | 'unreadable') {
    setQuery('');
    setState({ kind: 'search', error });
  }

  async function capturePhoto(event: ChangeEvent<HTMLInputElement>) {
    const photo = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!photo) return;

    setState({ kind: 'reading' });
    try {
      const resized = await shrinkPhoto(photo);
      // U11 owns matching and cross-checking, including barcode input from U09.
      const result = await readBox(resized, null);
      if (result.kind === 'read' && result.match && (!result.fake || cache.length > 0)) {
        const medicine = result.match.medicine;
        const product = drugs.find(({ id }) => id === medicine.productId);
        if (product) {
          setState({ kind: 'confirm', candidate: { source: 'camera', product, photo: resized, fake: result.fake, medicine } });
          return;
        }
      }
      openSearch('unreadable');
    } catch {
      openSearch('photoError');
    }
  }

  function recordAnswer(answer: PatientAnswer) {
    // This records the patient's selection. U11 owns durable medicine confirmations.
    setAnswers((previous) => [...previous, answer]);
    setState({ kind: 'confirmed' });
  }

  async function continueToHealth() {
    if (saving) return;
    setSaveError(false);
    setSaving(true);
    try {
      const saved = await saveScanSelection({ patientId, selections: answers.map((answer) => ({
        productId: answer.product.id, source: answer.source,
        strength: answer.enteredStrength.value, frequency: answer.enteredFrequency.value,
      })) });
      if (saved) {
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
    setAnswers((previous) => previous.filter((_, answerIndex) => answerIndex !== index));
    if (answers.length === 1) {
      setState({ kind: 'capture' });
      requestAnimationFrame(() => captureButton.current?.focus());
    }
  }

  function productList(products: readonly Drug[], source: 'manual' | 'cache') {
    return (
      <ul className="divide-y divide-line overflow-hidden rounded-control border border-line bg-surface">
        {products.map((product) => (
          <li key={product.id}>
            <button
              type="button"
              className="flex min-h-tap w-full touch-manipulation items-center justify-between gap-3 px-3 py-2 text-start text-body font-semibold hover:bg-brand-soft active:bg-brand-soft focus-visible:outline-offset-0"
              onClick={() => setState({ kind: 'confirm', candidate: { source, product } })}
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
      {state.kind !== 'confirm' && <h1 className="text-title font-bold">{shellCopy[lang].screens.scan[0]}</h1>}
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
          <label className="block text-body font-semibold" htmlFor={`${cameraLabel}-search`}>{copy.searchLabel}</label>
          <input ref={search} id={`${cameraLabel}-search`} type="search" dir="auto" autoComplete="off"
            className={scanInputClass} value={query} onChange={(event) => setQuery(event.target.value)} />
          {!term && <p className="text-body text-muted-ink">{copy.searchHint}</p>}
          {term && (results.length ? productList(results, 'manual') : (
            <p role="status" className="text-body text-muted-ink"><Message id="scan.noResults" lang={lang} params={{}} /></p>
          ))}
          <Button className={secondaryButton} onClick={() => camera.current?.click()}>
            <Camera size={20} aria-hidden="true" />{copy.tryPhoto}
          </Button>
        </section>
      )}

      {(state.kind === 'capture' || state.kind === 'search') && cache.length > 0 && (
        <Button className={`${secondaryButton} w-full`} onClick={() => setState({ kind: 'cache' })}>
          <FlaskConical size={20} aria-hidden="true" />{copy.useCache}
        </Button>
      )}

      {state.kind === 'cache' && (
        <section className="space-y-3">
          <h2 ref={heading} tabIndex={-1} className="text-section font-bold">{copy.cacheTitle}</h2>
          {productList(cache, 'cache')}
          <Button className={secondaryButton} onClick={() => openSearch()}>
            <Search size={20} aria-hidden="true" />{copy.search}
          </Button>
        </section>
      )}

      {state.kind === 'confirm' && (
        <ConfirmMedicine lang={lang} candidate={state.candidate} onConfirm={recordAnswer} onReject={() => openSearch()} />
      )}

      {state.kind === 'confirmed' && (
        <section className="space-y-4">
          <h2 ref={heading} tabIndex={-1} className="text-section font-bold">{copy.confirmed}</h2>
          <ul className="divide-y divide-line rounded-panel border border-line bg-surface">
            {answers.map(({ product, source, enteredStrength, enteredFrequency }, index) => (
              <li key={index} className="flex flex-wrap items-start gap-3 p-4">
                <Check size={22} aria-hidden="true" className="mt-1 shrink-0 text-brand" />
                <div className="min-w-0 flex-1 space-y-1">
                  <bdi className="block wrap-anywhere text-body font-semibold">{productName(product)}</bdi>
                  {source === 'cache' && <p className="text-ui text-fake-ink">{copy.cached}</p>}
                  {source === 'simulation' && <p className="text-ui text-fake-ink">{copy.simulated}</p>}
                  {[enteredStrength, enteredFrequency].map((field, fieldIndex) => field.value !== null && (
                    <p key={fieldIndex} className="wrap-anywhere text-body">
                      <bdi>{field.value}</bdi> <span className="text-ui text-muted-ink">{copy.patientEntered}</span>
                    </p>
                  ))}
                </div>
                <Button className={secondaryButton} aria-label={`${copy.remove} (${productName(product)})`}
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
          {copy.reviewConfirmed}
        </Button>
      )}
    </div>
  );
}
