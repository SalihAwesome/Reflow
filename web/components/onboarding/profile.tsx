'use client';

import Link from 'next/link';
import { ArrowLeft, ArrowRight, Check, CircleAlert, Clock3, ShieldCheck } from 'lucide-react';
import { useActionState, useEffect, useRef, useState, useSyncExternalStore, useTransition, type FormEvent } from 'react';
import { Message } from '../../lib/messages';
import { signInPatient, savePatientProfile } from '../../lib/onboarding/actions';
import { onboardingCopy } from '../../lib/onboarding/copy';
import { parseProfileFields, type OnboardingState, type WindowPreview } from '../../lib/onboarding/model';
import { shellCopy } from '../../lib/shell/copy';
import { screenHref, type ShellLanguage } from '../../lib/shell/routes';
import { Button, buttonVariants } from '../ui/button';

const inputClass = 'w-full min-h-tap rounded-control border border-line bg-surface px-3 py-2 text-body text-ink';
const labelClass = 'grid min-w-0 gap-1 text-body font-semibold';
const panelClass = 'rounded-panel border border-line bg-surface p-4 sm:p-5';
const subscribeToHydration = () => () => undefined;

function Status({ id, lang, error = true }: { id: string; lang: ShellLanguage; error?: boolean }) {
  return (
    <p role={error ? 'alert' : 'status'} className="flex items-start gap-2 text-body text-ink">
      <CircleAlert size={20} className="mt-1 shrink-0 text-brand" aria-hidden="true" />
      <Message id={id} lang={lang} params={{}} />
    </p>
  );
}

function FieldIssue({ field, lang }: { field: 'ageYears' | 'weightKg' | 'pharmacyId'; lang: ShellLanguage }) {
  return (
    <p id={field + '-error'} className="mt-1 text-body text-red-ink" role="alert">
      <Message id={'onboarding.' + field} lang={lang} params={{}} />
    </p>
  );
}

function MealTimes({ window, demo, lang }: { window: WindowPreview; demo: boolean; lang: ShellLanguage }) {
  const copy = onboardingCopy[lang];
  const locale = lang === 'ar' ? 'ar-QA-u-nu-arab' : 'en-QA';
  const dateFormat = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'Asia/Qatar' });
  const timeFormat = new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Qatar' });
  return (
    <section aria-label={copy.window} className="rounded-panel bg-brand-soft p-4 sm:p-5">
      <h2 className="flex items-center gap-2 text-section font-semibold text-brand-deep">
        <Clock3 size={20} className="shrink-0" aria-hidden="true" />
        {copy.window}
      </h2>
      {window.kind === 'ready' ? (
        <>
          <p className="mt-1 text-body text-muted-ink">
            {demo && <>{copy.demoWindow} · </>}
            <time dateTime={window.date}>{dateFormat.format(new Date(window.date + 'T00:00:00Z'))}</time>
          </p>
          <dl className="my-3 grid grid-cols-2 gap-3 border-y border-line py-3">
            {([[copy.iftar, window.iftar], [copy.suhoor, window.suhoor]] as const).map(([label, time]) => (
              <div key={label}>
                <dt className="text-body text-muted-ink">{label}</dt>
                <dd className="text-section font-semibold tabular-nums text-brand-deep">
                  <time dateTime={time}>{timeFormat.format(new Date(time))}</time>
                </dd>
              </div>
            ))}
          </dl>
          {window.unverified && <p className="text-body text-muted-ink">{copy.timetableCheck}</p>}
        </>
      ) : <div className="mt-2"><Status id="onboarding.windowUnavailable" lang={lang} error={false} /></div>}
    </section>
  );
}

function SignIn({ lang, wrongAccount }: { lang: ShellLanguage; wrongAccount: boolean }) {
  const copy = onboardingCopy[lang];
  const [error, action, pending] = useActionState(signInPatient.bind(null, lang), null);
  return (
    <div className="mt-4 space-y-4">
      {wrongAccount && <Status id="onboarding.wrongAccount" lang={lang} />}
      <form action={action} className={`${panelClass} space-y-4`}>
        <h2 className="text-section font-semibold">{copy.signIn}</h2>
        <label className={labelClass}>
          {copy.email}
          <input name="email" type="email" dir="ltr" autoComplete="username" className={inputClass} required />
        </label>
        <label className={labelClass}>
          {copy.password}
          <input name="password" type="password" autoComplete="current-password" className={inputClass} required />
        </label>
        {error && <Status id={error} lang={lang} />}
        <Button type="submit" disabled={pending} className="w-full text-body">
          {pending ? copy.signingIn : copy.signInAction}
        </Button>
      </form>
    </div>
  );
}

function Wizard({ lang, account }: { lang: ShellLanguage; account: Extract<OnboardingState, { kind: 'ready' }> }) {
  const copy = onboardingCopy[lang];
  const numbers = new Intl.NumberFormat(lang === 'ar' ? 'ar-QA-u-nu-arab' : 'en', {
    useGrouping: false, maximumSignificantDigits: 21,
  });
  const [age, setAge] = useState(() => account.patient?.ageYears == null ? '' : numbers.format(account.patient.ageYears));
  const [weight, setWeight] = useState(() => account.patient?.weightKg == null ? '' : numbers.format(account.patient.weightKg));
  const [pharmacy, setPharmacy] = useState(account.patient?.pharmacyId ?? '');
  const [consent, setConsent] = useState(account.consent);
  const [keepPhotos, setKeepPhotos] = useState(account.keepPhotos);
  const [step, setStep] = useState<'profile' | 'consent' | 'saved'>('profile');
  const [error, setError] = useState<string | null>(null);
  const [invalidFields, setInvalidFields] = useState<readonly (PropertyKey | undefined)[]>([]);
  const [pending, startSave] = useTransition();
  const hydrated = useSyncExternalStore(subscribeToHydration, () => true, () => false);
  const title = useRef<HTMLHeadingElement>(null);
  const profileForm = useRef<HTMLFormElement>(null);

  useEffect(() => { title.current?.focus(); }, [step]);
  useEffect(() => {
    const first = invalidFields[0];
    if (typeof first !== 'string') return;
    const control = profileForm.current?.elements.namedItem(first);
    if (control instanceof HTMLElement) control.focus();
  }, [invalidFields]);

  function continueToConsent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const profile = parseProfileFields(age, weight, pharmacy);
    if (!profile.success) {
      setInvalidFields(profile.error.issues.map((issue) => issue.path[0]));
      return;
    }
    setInvalidFields([]);
    setError(null);
    setStep('consent');
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!consent || keepPhotos === null || pending) return;
    const profile = parseProfileFields(age, weight, pharmacy);
    if (!profile.success) {
      setStep('profile');
      setInvalidFields(profile.error.issues.map((issue) => issue.path[0]));
      return;
    }
    setError(null);
    startSave(async () => {
      try {
        const result = await savePatientProfile({
          ...profile.data, city: 'Doha', language: lang, consent, keepPhotos,
          photoConsentId: account.photoConsentId, accountId: account.accountId,
        });
        if (result.kind === 'saved') setStep('saved');
        else if (result.kind === 'sign-in') setError('onboarding.sessionExpired');
        else if (result.kind === 'conflict') setError('onboarding.consentConflict');
        else if (result.kind === 'invalid') setError('onboarding.invalidProfile');
        else setError('onboarding.saveError');
      } catch {
        setError('onboarding.saveError');
      }
    });
  }

  const heading = step === 'profile' ? shellCopy[lang].screens.profile[0]
    : step === 'consent' ? copy.consentTitle : copy.saved;
  const consentHelp = !consent && keepPhotos === null ? copy.consentHelp
    : !consent ? copy.agreeHelp : keepPhotos === null ? copy.photoHelp : null;
  const ageInvalid = invalidFields.includes('ageYears');
  const weightInvalid = invalidFields.includes('weightKg');
  const pharmacyInvalid = invalidFields.includes('pharmacyId');
  const needsReload = error === 'onboarding.consentConflict' || error === 'onboarding.sessionExpired';

  return (
    <>
      <h1 ref={title} tabIndex={-1} className="text-title font-bold focus:outline-none">{heading}</h1>
      {step !== 'saved' && <p className="mt-1 text-body font-semibold text-brand-deep">
        {step === 'profile' ? copy.profileStep : copy.consentStep}
      </p>}
      {step === 'profile' && (
        <div className="mt-3 space-y-5">
          <p className="text-body text-muted-ink">{copy.profileIntro}</p>
          <form ref={profileForm} method="post" onSubmit={continueToConsent} noValidate className="space-y-4">
            <div className={panelClass + ' space-y-4'}>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelClass}>
                    {copy.age}
                    <input id="ageYears" inputMode="numeric" className={inputClass} value={age} onChange={(event) => setAge(event.target.value)}
                      aria-invalid={ageInvalid || undefined} aria-describedby={ageInvalid ? 'ageYears-error' : undefined} required />
                  </label>
                  {ageInvalid && <FieldIssue field="ageYears" lang={lang} />}
                </div>
                <div>
                  <label className={labelClass}>
                    {copy.weight}
                    <input id="weightKg" inputMode="decimal" className={inputClass} value={weight} onChange={(event) => setWeight(event.target.value)}
                      aria-invalid={weightInvalid || undefined} aria-describedby={weightInvalid ? 'weightKg-error' : undefined} required />
                  </label>
                  {weightInvalid && <FieldIssue field="weightKg" lang={lang} />}
                </div>
              </div>
              <label className="flex items-center justify-between gap-2 border-y border-line py-2 text-body">
                {copy.city}
                <output className="font-semibold text-brand-deep" aria-live="off">{copy.doha}</output>
              </label>
              <label className={labelClass}>
                {copy.pharmacy}
                <select id="pharmacyId" value={pharmacy} onChange={(event) => setPharmacy(event.target.value)} className={inputClass}
                  aria-invalid={pharmacyInvalid || undefined} aria-describedby={pharmacyInvalid ? 'pharmacyId-error' : undefined} required>
                  <option value="" disabled>{copy.choosePharmacy}</option>
                  {account.pharmacies.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
                </select>
              </label>
              {pharmacyInvalid && <FieldIssue field="pharmacyId" lang={lang} />}
            </div>
            {error && <Status id={error} lang={lang} />}
            <Button type="submit" disabled={!hydrated} className="w-full gap-2 text-body">
              {copy.next}<ArrowRight size={20} className="directional-icon shrink-0" aria-hidden="true" />
            </Button>
          </form>
          <MealTimes window={account.window} demo={account.fake} lang={lang} />
        </div>
      )}
      {step === 'consent' && (
        <form method="post" onSubmit={save} className="mt-4 space-y-5" aria-busy={pending}>
          <div className={panelClass + ' space-y-4'}>
            <p id="onboarding-data-use" className="text-body text-muted-ink">{copy.dataUse}</p>
            <label className="flex min-h-tap cursor-pointer items-start gap-3 border-t border-line pt-3 text-body font-semibold">
              <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)}
                aria-describedby="onboarding-data-use" className="mt-1 size-5 shrink-0 accent-brand" disabled={pending} required />
              {copy.consent}
            </label>
          </div>
          <fieldset disabled={pending} className="min-w-0" aria-describedby="onboarding-photo-use">
            <legend className="text-section font-semibold">{copy.photoHeading}</legend>
            <p id="onboarding-photo-use" className="mb-3 mt-1 text-body text-muted-ink">{copy.photoUse}</p>
            <div className="divide-y divide-line rounded-panel border border-line bg-surface">
              {([[false, copy.deletePhotos], [true, copy.keepPhotos]] as const).map(([value, label]) => (
                <label key={label} className="flex min-h-tap cursor-pointer items-center gap-3 px-4 py-3 text-body font-semibold">
                  <input name="photo-retention" type="radio" checked={keepPhotos === value} onChange={() => setKeepPhotos(value)}
                    className="size-5 shrink-0 accent-brand" required />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
          {error && <Status id={error} lang={lang} />}
          <div className="space-y-1">
            {consentHelp && <p id="onboarding-consent-help" className="mb-2 text-body text-muted-ink">{consentHelp}</p>}
            {needsReload ? (
              <Button onClick={() => window.location.reload()} className="w-full text-body">{copy.retry}</Button>
            ) : (
              <Button type="submit" disabled={!!consentHelp || pending}
                aria-describedby={consentHelp ? 'onboarding-consent-help' : undefined} className="w-full gap-2 text-body">
                {pending ? copy.saving : copy.save}
                <ArrowRight size={20} className="directional-icon shrink-0" aria-hidden="true" />
              </Button>
            )}
            <button type="button" disabled={pending} onClick={() => { setError(null); setStep('profile'); }}
              className="flex min-h-tap w-full items-center justify-center gap-2 rounded-control px-3 text-body font-semibold text-brand-deep hover:bg-brand-soft active:bg-brand-soft">
              <ArrowLeft size={20} className="directional-icon shrink-0" aria-hidden="true" />{copy.back}
            </button>
          </div>
        </form>
      )}
      {step === 'saved' && (
        <div className={panelClass + ' mt-4 flex flex-wrap items-center gap-4'}>
          <span className="grid size-tap shrink-0 place-items-center rounded-control bg-brand-soft text-brand-deep">
            <Check aria-hidden="true" />
          </span>
          <Link href={screenHref('scan', lang)} prefetch={false} className={buttonVariants({ className: 'flex-1 gap-2 text-body' })}>
            {copy.scan}<ArrowRight size={20} className="directional-icon shrink-0" aria-hidden="true" />
          </Link>
        </div>
      )}
    </>
  );
}

export function PatientProfile({ lang, state }: { lang: ShellLanguage; state: OnboardingState }) {
  if (state.kind === 'ready' && state.pharmacies.length) return <Wizard lang={lang} account={state} />;
  const copy = onboardingCopy[lang];
  const wantsSignIn = state.kind === 'sign-in' || state.kind === 'forbidden';
  return (
    <>
      <h1 className="text-title font-bold">{shellCopy[lang].screens.profile[0]}</h1>
      {wantsSignIn ? <SignIn lang={lang} wrongAccount={state.kind === 'forbidden'} /> : (
        <div className={panelClass + ' mt-4 space-y-4'}>
          <ShieldCheck size={24} className="text-brand" aria-hidden="true" />
          <Status lang={lang} id={state.kind === 'unavailable' ? 'onboarding.loadError' : 'onboarding.noPharmacies'}
            error={state.kind === 'unavailable'} />
          <Link href={screenHref('profile', lang)} onClick={(event) => { event.preventDefault(); window.location.reload(); }}
            className={buttonVariants({ className: 'text-body' })}>{copy.retry}</Link>
        </div>
      )}
    </>
  );
}
