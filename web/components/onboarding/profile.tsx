'use client';

import Link from 'next/link';
import { ArrowLeft, ArrowRight, Camera, Check, CircleAlert, Clock3, MapPin, ShieldCheck, Sunrise, Sunset } from 'lucide-react';
import { useActionState, useEffect, useRef, useState, useSyncExternalStore, useTransition, type FormEvent } from 'react';
import { Message } from '../../lib/messages';
import { signInDemoPatient, signInPatient, signUpPatient, savePatientProfile } from '../../lib/onboarding/actions';
import { onboardingCopy } from '../../lib/onboarding/copy';
import { parseProfileFields, type OnboardingState, type WindowPreview } from '../../lib/onboarding/model';
import { shellCopy } from '../../lib/shell/copy';
import { screenHref, type ShellLanguage } from '../../lib/shell/routes';
import { DemoAccess } from '../demo-clock/demo-access';
import { AccessField } from '../ui/access-field';
import { Button, buttonVariants } from '../ui/button';
import { CheckPop, SlideIn } from '../ui/motion';

const inputClass = 'min-h-tap w-full min-w-0 rounded-control border border-muted-ink/70 bg-paper px-3 py-2 text-body font-normal text-ink tabular-nums focus:border-brand aria-invalid:border-red-ink';
const labelClass = 'grid min-w-0 gap-1.5 text-body font-semibold';
const panelClass = 'rounded-panel border border-line bg-surface p-4 sm:p-6';
const accountToggleClass = 'w-full bg-surface text-body text-brand underline underline-offset-4 hover:bg-brand-soft active:bg-brand-soft';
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
          <dl className="my-3 grid grid-cols-2 divide-x divide-brand/25 border-y border-brand/25 py-3">
            {([[copy.iftar, window.iftar, Sunset], [copy.suhoor, window.suhoor, Sunrise]] as const).map(([label, time, Icon]) => (
              <div key={label} className="first:pe-3 last:ps-3">
                <dt className="flex flex-wrap items-center gap-x-2 text-body text-brand-deep">
                  <Icon size={20} aria-hidden="true" />{label}
                </dt>
                <dd className="mt-1 text-section font-bold tabular-nums text-brand-deep">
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

function PatientAccess({ lang, wrongAccount, demoEnabled, signUp }: {
  lang: ShellLanguage; wrongAccount: boolean; demoEnabled: boolean; signUp: boolean;
}) {
  const [mode, setMode] = useState<'sign-in' | 'sign-up'>(signUp && !wrongAccount ? 'sign-up' : 'sign-in');
  const [email, setEmail] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const switched = useRef(false);

  useEffect(() => {
    if (switched.current) heading.current?.focus();
  }, [mode]);

  function switchMode(next: typeof mode, currentEmail: string) {
    switched.current = true;
    setEmail(currentEmail);
    setMode(next);
  }

  const copy = onboardingCopy[lang];
  return (
    <div className="mt-5 space-y-5">
      {wrongAccount && <Status id="onboarding.wrongAccount" lang={lang} />}
      <section className={`${panelClass} space-y-5`} aria-labelledby="patient-access-title">
        <h2 id="patient-access-title" ref={heading} tabIndex={-1} className="text-section font-bold text-brand-deep">
          {mode === 'sign-in' ? copy.signIn : copy.createAccount}
        </h2>
        {mode === 'sign-in' ? (
          <SignIn lang={lang} initialEmail={email} onSignUp={wrongAccount ? undefined : (value) => switchMode('sign-up', value)} />
        ) : <SignUp lang={lang} initialEmail={email} onSignIn={(value) => switchMode('sign-in', value)} />}
      </section>
      {mode === 'sign-in' && demoEnabled && <DemoAccess lang={lang} signInAction={signInDemoPatient.bind(null, lang)} />}
    </div>
  );
}

function SignIn({ lang, initialEmail, onSignUp }: { lang: ShellLanguage; initialEmail: string; onSignUp?: (email: string) => void }) {
  const copy = onboardingCopy[lang];
  const [error, action, pending] = useActionState(signInPatient.bind(null, lang), null);
  const email = useRef<HTMLInputElement>(null);
  return (
    <form action={action} className="space-y-4" aria-busy={pending}>
      <AccessField label={copy.email} ref={email} name="email" type="email" dir="ltr" autoComplete="username" defaultValue={initialEmail} required />
      <AccessField label={copy.password} name="password" type="password" autoComplete="current-password" required />
      {error && <Status id={error} lang={lang} />}
      <Button type="submit" disabled={pending} className="w-full rounded-pill py-3 text-body">
        {pending ? copy.signingIn : copy.signInAction}
        <ArrowRight size={20} className="directional-icon shrink-0" aria-hidden="true" />
      </Button>
      {onSignUp && <Button disabled={pending} className={accountToggleClass} onClick={() => onSignUp(email.current?.value ?? '')}>
        {copy.createAccount}
      </Button>}
    </form>
  );
}

function DemoWarning({ lang }: { lang: ShellLanguage }) {
  return <p className="flex items-start gap-2 rounded-control bg-fake-surface p-3 text-body text-fake-ink">
    <CircleAlert size={20} className="mt-1 shrink-0" aria-hidden="true" />
    {onboardingCopy[lang].demoWarning}
  </p>;
}

function SignUp({ lang, initialEmail, onSignIn }: { lang: ShellLanguage; initialEmail: string; onSignIn: (email: string) => void }) {
  const copy = onboardingCopy[lang];
  const [result, action, pending] = useActionState(signUpPatient.bind(null, lang), null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState(initialEmail);
  const form = useRef<HTMLFormElement>(null);
  const invalid = result?.kind === 'invalid' ? result.fields : [];
  const message = result?.kind === 'email-exists' ? copy.emailExists
    : result?.kind === 'sign-in' ? copy.accountCreated
      : result?.kind === 'unavailable' ? copy.signUpUnavailable : null;

  useEffect(() => {
    if (result?.kind !== 'invalid') return;
    const field = form.current?.elements.namedItem(result.fields[0]);
    if (field instanceof HTMLElement) field.focus();
  }, [result]);

  return (
    <form ref={form} action={action} noValidate aria-busy={pending} className="space-y-4">
      <DemoWarning lang={lang} />
      <div>
        <AccessField label={copy.name} name="name" autoComplete="name" dir="auto" value={name} maxLength={120} required
          onChange={(event) => setName(event.target.value)} aria-invalid={invalid.includes('name') || undefined}
          aria-describedby={invalid.includes('name') ? 'sign-up-name-error' : undefined} />
        {invalid.includes('name') && <p id="sign-up-name-error" role="alert" className="text-body text-red-ink">{copy.nameError}</p>}
      </div>
      <div>
        <AccessField label={copy.email} name="email" type="email" dir="ltr" autoComplete="username" value={email} required
          onChange={(event) => setEmail(event.target.value)} aria-invalid={invalid.includes('email') || undefined}
          aria-describedby={invalid.includes('email') ? 'sign-up-email-error' : undefined} />
        {invalid.includes('email') && <p id="sign-up-email-error" role="alert" className="text-body text-red-ink">{copy.emailError}</p>}
      </div>
      <div>
        <AccessField label={copy.password} name="password" type="password" autoComplete="new-password" minLength={8} required
          aria-invalid={invalid.includes('password') || undefined} aria-describedby="sign-up-password-hint" />
        <p id="sign-up-password-hint" role={invalid.includes('password') ? 'alert' : undefined}
          className={'mt-1 text-body ' + (invalid.includes('password') ? 'text-red-ink' : 'text-muted-ink')}>
          {result?.kind === 'invalid' && result.weakPassword ? copy.weakPassword : copy.passwordMinimum}
        </p>
      </div>
      {message && <p role={result?.kind === 'sign-in' ? 'status' : 'alert'}
        className={'rounded-control p-3 text-body ' + (result?.kind === 'sign-in' ? 'bg-brand-soft text-brand-deep' : 'bg-amber-surface text-amber-ink')}>
        {message}
      </p>}
      {result?.kind !== 'sign-in' && <Button type="submit" disabled={pending} className="w-full rounded-pill py-3 text-body">
        {pending ? copy.creatingAccount : copy.createAccount}
        <ArrowRight size={20} className="directional-icon shrink-0" aria-hidden="true" />
      </Button>}
      <Button disabled={pending} className={result?.kind === 'sign-in' ? 'w-full rounded-pill py-3 text-body' : accountToggleClass}
        onClick={() => onSignIn(email)}>{copy.signInAction}</Button>
    </form>
  );
}

function Wizard({ lang, account, startAtConsent }: {
  lang: ShellLanguage; account: Extract<OnboardingState, { kind: 'ready' }>; startAtConsent: boolean;
}) {
  const copy = onboardingCopy[lang];
  const numbers = new Intl.NumberFormat(lang === 'ar' ? 'ar-QA-u-nu-arab' : 'en', {
    useGrouping: false, maximumSignificantDigits: 21,
  });
  const [age, setAge] = useState(() => account.patient?.ageYears == null ? '' : numbers.format(account.patient.ageYears));
  const [weight, setWeight] = useState(() => account.patient?.weightKg == null ? '' : numbers.format(account.patient.weightKg));
  const [sex, setSex] = useState<string>(account.patient?.sex ?? '');
  const [pharmacy, setPharmacy] = useState(account.patient?.pharmacyId ?? '');
  const [consent, setConsent] = useState(account.consent);
  const [keepPhotos, setKeepPhotos] = useState(account.keepPhotos);
  const [step, setStep] = useState<'profile' | 'consent' | 'saved'>(startAtConsent && sex ? 'consent' : 'profile');
  // Null until the first step change, so the wizard does not slide in on top of the page transition.
  const [moved, setMoved] = useState<'forward' | 'back' | null>(null);
  function go(next: 'profile' | 'consent' | 'saved') {
    setMoved(next === 'profile' ? 'back' : 'forward');
    setStep(next);
  }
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
    const profile = parseProfileFields(age, weight, pharmacy, sex);
    if (!profile.success) {
      setInvalidFields(profile.error.issues.map((issue) => issue.path[0]));
      return;
    }
    setInvalidFields([]);
    setError(null);
    go('consent');
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!consent || keepPhotos === null || pending) return;
    const profile = parseProfileFields(age, weight, pharmacy, sex);
    if (!profile.success) {
      go('profile');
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
        if (result.kind === 'saved') go('saved');
        else if (result.kind === 'sign-in') setError('onboarding.sessionExpired');
        else if (result.kind === 'conflict') setError('onboarding.consentConflict');
        else if (result.kind === 'invalid') setError('onboarding.invalidProfile');
        else setError('onboarding.saveError');
      } catch {
        setError('onboarding.saveError');
      }
    });
  }

  const heading = step === 'profile' ? shellCopy[lang].screens.profile
    : step === 'consent' ? copy.consentTitle : copy.saved;
  const consentHelp = !consent && keepPhotos === null ? copy.consentHelp
    : !consent ? copy.agreeHelp : keepPhotos === null ? copy.photoHelp : null;
  const ageInvalid = invalidFields.includes('ageYears');
  const weightInvalid = invalidFields.includes('weightKg');
  const pharmacyInvalid = invalidFields.includes('pharmacyId');
  const needsReload = error === 'onboarding.consentConflict' || error === 'onboarding.sessionExpired';

  return (
    <SlideIn key={step} lang={lang} backwards={moved === 'back'} appear={moved !== null}>
      <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2">
        <h1 ref={title} tabIndex={-1} className="text-title font-bold focus:outline-none">{heading}</h1>
        {step !== 'saved' && <p className="grid gap-1.5 text-body font-semibold text-brand">
          {step === 'profile' ? copy.profileStep : copy.consentStep}
          <span aria-hidden="true" className="grid h-1.5 grid-cols-2 gap-1">
            <span className="rounded-pill bg-brand" />
            <span className={step === 'profile' ? 'rounded-pill bg-line' : 'rounded-pill bg-brand'} />
          </span>
        </p>}
      </div>
      {account.fake && step !== 'saved' && <div className="mt-3"><DemoWarning lang={lang} /></div>}
      {step === 'profile' && (
        <div className="mt-3 space-y-5">
          <p className="text-body text-muted-ink">{copy.profileIntro}</p>
          <form ref={profileForm} method="post" onSubmit={continueToConsent} noValidate className="space-y-4">
            <div className={panelClass + ' space-y-5'}>
              <div className="grid gap-4 compact:grid-cols-2">
                <div className="min-w-0">
                  <label className={labelClass}>
                    {copy.age}
                    <input id="ageYears" inputMode="numeric" className={inputClass} value={age} onChange={(event) => setAge(event.target.value)}
                      aria-invalid={ageInvalid || undefined} aria-describedby={ageInvalid ? 'ageYears-error' : undefined} required />
                  </label>
                  {ageInvalid && <FieldIssue field="ageYears" lang={lang} />}
                </div>
                <div className="min-w-0">
                  <label className={labelClass}>
                    {copy.weight}
                    <input id="weightKg" inputMode="decimal" className={inputClass} value={weight} onChange={(event) => setWeight(event.target.value)}
                      aria-invalid={weightInvalid || undefined} aria-describedby={weightInvalid ? 'weightKg-error' : undefined} required />
                  </label>
                  {weightInvalid && <FieldIssue field="weightKg" lang={lang} />}
                </div>
              </div>
              <div>
                <label className={labelClass}>{copy.sex}
                  <select id="sex" value={sex} onChange={(event) => setSex(event.target.value)} required className={inputClass}
                    aria-invalid={invalidFields.includes('sex') || undefined} aria-describedby="sex-hint">
                    <option value="" disabled>{copy.chooseSex}</option>
                    <option value="female">{copy.female}</option>
                    <option value="male">{copy.male}</option>
                  </select>
                </label>
                <p id="sex-hint" className="mt-1 text-body text-muted-ink">{copy.sexHint}</p>
                {invalidFields.includes('sex') && <p role="alert" className="text-body text-red-ink">{copy.chooseSex}</p>}
              </div>
              <label className="flex items-center gap-2 border-t border-line pt-4 text-body font-semibold">
                <MapPin size={20} className="shrink-0 text-brand" aria-hidden="true" />
                {copy.city}
                <output className="ms-auto text-brand-deep" aria-live="off">{copy.doha}</output>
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
            <Button type="submit" disabled={!hydrated} className="w-full py-3 text-body">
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
            <label className="flex min-h-tap cursor-pointer items-start gap-3 rounded-control border border-line p-3 text-body font-semibold has-checked:border-brand has-checked:bg-brand-soft">
              <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)}
                aria-describedby="onboarding-data-use" className="mt-1 size-6 shrink-0 accent-brand" disabled={pending} required />
              {copy.consent}
            </label>
          </div>
          <fieldset disabled={pending} className="min-w-0" aria-describedby="onboarding-photo-use">
            <legend className="text-section font-bold">
              <span className="flex items-center gap-2">
                <Camera size={22} className="shrink-0 text-brand" aria-hidden="true" />{copy.photoHeading}
              </span>
            </legend>
            <p id="onboarding-photo-use" className="mb-3 mt-1 text-body text-muted-ink">{copy.photoUse}</p>
            <div className="grid gap-2">
              {([[false, copy.deletePhotos], [true, copy.keepPhotos]] as const).map(([value, label]) => (
                <label key={label} className="flex min-h-tap cursor-pointer items-center gap-3 rounded-control border border-line bg-surface px-4 py-3 text-body font-semibold has-checked:border-brand has-checked:bg-brand-soft">
                  <input name="photo-retention" type="radio" checked={keepPhotos === value} onChange={() => setKeepPhotos(value)}
                    className="size-6 shrink-0 accent-brand" required />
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
                aria-describedby={consentHelp ? 'onboarding-consent-help' : undefined} className="w-full py-3 text-body">
                {pending ? copy.saving : copy.save}
                <ArrowRight size={20} className="directional-icon shrink-0" aria-hidden="true" />
              </Button>
            )}
            <button type="button" disabled={pending} onClick={() => { setError(null); go('profile'); }}
              className="press-feedback flex min-h-tap w-full items-center justify-center gap-2 rounded-control px-3 text-body font-semibold text-brand-deep hover:bg-brand-soft active:bg-brand-soft">
              <ArrowLeft size={20} className="directional-icon shrink-0" aria-hidden="true" />{copy.back}
            </button>
          </div>
        </form>
      )}
      {step === 'saved' && (
        <div className="mt-5 flex flex-col items-center gap-5">
          <span className="grid size-16 shrink-0 place-items-center rounded-pill bg-brand-soft text-brand-deep">
            <CheckPop><Check aria-hidden="true" /></CheckPop>
          </span>
          <Link href={screenHref('scan', lang)} prefetch={false} className={buttonVariants({ className: 'w-full py-3 text-body' })}>
            {copy.scan}<ArrowRight size={20} className="directional-icon shrink-0" aria-hidden="true" />
          </Link>
        </div>
      )}
    </SlideIn>
  );
}

export function PatientProfile({ lang, state, demoEnabled, startAtConsent = false, signUp = false }: {
  lang: ShellLanguage; state: OnboardingState; demoEnabled: boolean; startAtConsent?: boolean; signUp?: boolean;
}) {
  if (state.kind === 'ready' && state.pharmacies.length) return <Wizard lang={lang} account={state} startAtConsent={startAtConsent} />;
  const copy = onboardingCopy[lang];
  const wantsSignIn = state.kind === 'sign-in' || state.kind === 'forbidden';
  return (
    <>
      <h1 className="text-title font-bold">{shellCopy[lang].screens.profile}</h1>
      {wantsSignIn ? <PatientAccess lang={lang} wrongAccount={state.kind === 'forbidden'} demoEnabled={demoEnabled} signUp={signUp} /> : (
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
