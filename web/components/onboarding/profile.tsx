'use client';

import Link from 'next/link';
import { ArrowLeft, ArrowRight, Check, CircleAlert, Clock3, Sunrise, Sunset } from 'lucide-react';
import { useActionState, useEffect, useRef, useState, useSyncExternalStore, useTransition, type FormEvent } from 'react';
import { Message } from '../../lib/messages';
import { signInDemoPatient, signInPatient, signUpPatient, savePatientProfile } from '../../lib/onboarding/actions';
import { onboardingCopy } from '../../lib/onboarding/copy';
import { parseProfileFields, type OnboardingState, type WindowPreview } from '../../lib/onboarding/model';
import { shellCopy } from '../../lib/shell/copy';
import { screenHref, type ShellLanguage } from '../../lib/shell/routes';
import { DemoAccess } from '../demo-clock/demo-access';
import { Button, buttonVariants } from '../ui/button';
import { cn } from '../../lib/utils';
import { CheckPop, SlideIn } from '../ui/motion';

const inputClass = 'w-full min-h-tap rounded-control border border-line-strong bg-paper px-3 py-2 text-body font-normal text-ink hover:border-brand disabled:opacity-60';
const labelClass = 'grid min-w-0 gap-1.5 text-ui font-semibold';
const panelClass = 'rounded-panel border border-line bg-surface p-4 sm:p-5';
const optionClass = 'flex min-h-tap cursor-pointer items-start gap-3 rounded-control border border-line bg-paper px-3 py-3 text-body font-semibold hover:border-line-strong has-checked:border-brand has-checked:bg-brand-soft has-disabled:cursor-not-allowed has-disabled:opacity-60';
const accountToggleClass = 'w-full text-body';
const subscribeToHydration = () => () => undefined;

function Status({ id, lang, error = true }: { id: string; lang: ShellLanguage; error?: boolean }) {
  return (
    <p role={error ? 'alert' : 'status'} className={cn('flex items-start gap-2 text-body', error ? 'text-red-ink' : 'text-muted-ink')}>
      <CircleAlert size={20} className="mt-1 shrink-0" aria-hidden="true" />
      <Message id={id} lang={lang} params={{}} />
    </p>
  );
}

function FieldIssue({ field, lang }: { field: 'ageYears' | 'weightKg' | 'pharmacyId'; lang: ShellLanguage }) {
  return (
    <p id={field + '-error'} className="mt-1.5 text-ui text-red-ink" role="alert">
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
    <section aria-label={copy.window} className="overflow-hidden rounded-panel border border-line bg-surface">
      <div className="space-y-0.5 border-b border-line bg-canvas px-4 py-3">
        <h2 className="flex items-center gap-2 text-section font-semibold">
          <Clock3 size={20} strokeWidth={1.75} className="shrink-0 text-muted-ink" aria-hidden="true" />
          {copy.window}
        </h2>
        {window.kind === 'ready' && <p className="text-ui text-muted-ink">
          {demo && <>{copy.demoWindow} · </>}
          <time dateTime={window.date}>{dateFormat.format(new Date(window.date + 'T00:00:00Z'))}</time>
        </p>}
      </div>
      {window.kind === 'ready' ? (
        <>
          <dl className="divide-y divide-line">
            {([[copy.iftar, window.iftar, Sunset], [copy.suhoor, window.suhoor, Sunrise]] as const).map(([label, time, Icon]) => (
              <div key={label} className="flex items-center justify-between gap-3 px-4 py-3">
                <dt className="flex min-w-0 items-center gap-2 text-body font-semibold">
                  <Icon size={20} strokeWidth={1.75} className="shrink-0 text-muted-ink" aria-hidden="true" />
                  {label}
                </dt>
                <dd className="board-figures shrink-0 text-time font-semibold tabular-nums">
                  <time dateTime={time}>{timeFormat.format(new Date(time))}</time>
                </dd>
              </div>
            ))}
          </dl>
          {window.unverified && <p className="border-t border-line px-4 py-3 text-ui text-muted-ink">{copy.timetableCheck}</p>}
        </>
      ) : <div className="px-4 py-3"><Status id="onboarding.windowUnavailable" lang={lang} error={false} /></div>}
    </section>
  );
}

function PatientAccess({ lang, wrongAccount, demoEnabled }: {
  lang: ShellLanguage; wrongAccount: boolean; demoEnabled: boolean;
}) {
  const [mode, setMode] = useState<'sign-in' | 'sign-up'>('sign-in');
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
    <div className="mt-5 space-y-4">
      {wrongAccount && <Status id="onboarding.wrongAccount" lang={lang} />}
      <section className={`${panelClass} space-y-4`} aria-labelledby="patient-access-title">
        <h2 id="patient-access-title" ref={heading} tabIndex={-1} className="text-section font-semibold">
          {mode === 'sign-in' ? copy.signIn : copy.createAccount}
        </h2>
        {mode === 'sign-in' ? (
          <SignIn lang={lang} initialEmail={email} onSignUp={wrongAccount ? undefined : (value) => switchMode('sign-up', value)} />
        ) : <SignUp lang={lang} initialEmail={email} onSignIn={(value) => switchMode('sign-in', value)} />}
        {mode === 'sign-in' && demoEnabled && <div className="border-t border-line pt-4">
          <DemoAccess lang={lang} signInAction={signInDemoPatient.bind(null, lang)} />
        </div>}
      </section>
    </div>
  );
}

function SignIn({ lang, initialEmail, onSignUp }: { lang: ShellLanguage; initialEmail: string; onSignUp?: (email: string) => void }) {
  const copy = onboardingCopy[lang];
  const [error, action, pending] = useActionState(signInPatient.bind(null, lang), null);
  const email = useRef<HTMLInputElement>(null);
  return (
    <form action={action} className="space-y-4" aria-busy={pending}>
      <label className={labelClass}>
        {copy.email}
        <input ref={email} name="email" type="email" dir="ltr" autoComplete="username" defaultValue={initialEmail}
          className={inputClass} required />
      </label>
      <label className={labelClass}>
        {copy.password}
        <input name="password" type="password" autoComplete="current-password" className={inputClass} required />
      </label>
      {error && <Status id={error} lang={lang} />}
      <Button type="submit" disabled={pending} className="w-full text-body">
        {pending ? copy.signingIn : copy.signInAction}
      </Button>
      {onSignUp && <Button variant="outline" disabled={pending} className={accountToggleClass} onClick={() => onSignUp(email.current?.value ?? '')}>
        {copy.createAccount}
      </Button>}
    </form>
  );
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
      <p className="flex items-start gap-2 rounded-control bg-fake-surface px-3 py-2 text-body text-fake-ink">
        <CircleAlert size={20} className="mt-1 shrink-0" aria-hidden="true" />
        {copy.demoWarning}
      </p>
      <div>
        <label className={labelClass}>{copy.name}
          <input name="name" autoComplete="name" dir="auto" className={inputClass} value={name} maxLength={120} required
            onChange={(event) => setName(event.target.value)} aria-invalid={invalid.includes('name') || undefined}
            aria-describedby={invalid.includes('name') ? 'sign-up-name-error' : undefined} />
        </label>
        {invalid.includes('name') && <p id="sign-up-name-error" role="alert" className="mt-1.5 text-ui text-red-ink">{copy.nameError}</p>}
      </div>
      <div>
        <label className={labelClass}>{copy.email}
          <input name="email" type="email" dir="ltr" autoComplete="username" className={inputClass} value={email} required
            onChange={(event) => setEmail(event.target.value)} aria-invalid={invalid.includes('email') || undefined}
            aria-describedby={invalid.includes('email') ? 'sign-up-email-error' : undefined} />
        </label>
        {invalid.includes('email') && <p id="sign-up-email-error" role="alert" className="mt-1.5 text-ui text-red-ink">{copy.emailError}</p>}
      </div>
      <div>
        <label className={labelClass}>{copy.password}
          <input name="password" type="password" autoComplete="new-password" className={inputClass} minLength={8} required
            aria-invalid={invalid.includes('password') || undefined} aria-describedby="sign-up-password-hint" />
        </label>
        <p id="sign-up-password-hint" role={invalid.includes('password') ? 'alert' : undefined}
          className={cn('mt-1.5 text-ui', invalid.includes('password') ? 'text-red-ink' : 'text-muted-ink')}>
          {result?.kind === 'invalid' && result.weakPassword ? copy.weakPassword : copy.passwordMinimum}
        </p>
      </div>
      {message && <p role={result?.kind === 'sign-in' ? 'status' : 'alert'} className="text-body text-ink">{message}</p>}
      {result?.kind !== 'sign-in' && <Button type="submit" disabled={pending} className="w-full text-body">
        {pending ? copy.creatingAccount : copy.createAccount}
      </Button>}
      <Button variant="outline" disabled={pending} className={accountToggleClass} onClick={() => onSignIn(email)}>{copy.signInAction}</Button>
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
  const [pharmacy, setPharmacy] = useState(account.patient?.pharmacyId ?? '');
  const [consent, setConsent] = useState(account.consent);
  const [keepPhotos, setKeepPhotos] = useState(account.keepPhotos);
  const [step, setStep] = useState<'profile' | 'consent' | 'saved'>(startAtConsent ? 'consent' : 'profile');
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
    const profile = parseProfileFields(age, weight, pharmacy);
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
    const profile = parseProfileFields(age, weight, pharmacy);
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

  const heading = step === 'profile' ? shellCopy[lang].screens.profile[0]
    : step === 'consent' ? copy.consentTitle : copy.saved;
  const consentHelp = !consent && keepPhotos === null ? copy.consentHelp
    : !consent ? copy.agreeHelp : keepPhotos === null ? copy.photoHelp : null;
  const ageInvalid = invalidFields.includes('ageYears');
  const weightInvalid = invalidFields.includes('weightKg');
  const pharmacyInvalid = invalidFields.includes('pharmacyId');
  const needsReload = error === 'onboarding.consentConflict' || error === 'onboarding.sessionExpired';

  return (
    <SlideIn key={step} lang={lang} backwards={moved === 'back'} appear={moved !== null}>
      <h1 ref={title} tabIndex={-1} className="text-title font-semibold focus:outline-none">{heading}</h1>
      <StepMarker lang={lang} step={step} label={step === 'profile' ? copy.profileStep : step === 'consent' ? copy.consentStep : undefined} />
      {step === 'profile' && (
        <div className="mt-5">
          <p className="text-body text-muted-ink">{copy.profileIntro}</p>
          <form ref={profileForm} method="post" onSubmit={continueToConsent} noValidate className="mt-4 space-y-4">
            <div className={panelClass + ' space-y-5'}>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelClass}>
                    {copy.age}
                    <input id="ageYears" inputMode="numeric" className={cn(inputClass, 'board-figures')} value={age} onChange={(event) => setAge(event.target.value)}
                      aria-invalid={ageInvalid || undefined} aria-describedby={ageInvalid ? 'ageYears-error' : undefined} required />
                  </label>
                  {ageInvalid && <FieldIssue field="ageYears" lang={lang} />}
                </div>
                <div>
                  <label className={labelClass}>
                    {copy.weight}
                    <input id="weightKg" inputMode="decimal" className={cn(inputClass, 'board-figures')} value={weight} onChange={(event) => setWeight(event.target.value)}
                      aria-invalid={weightInvalid || undefined} aria-describedby={weightInvalid ? 'weightKg-error' : undefined} required />
                  </label>
                  {weightInvalid && <FieldIssue field="weightKg" lang={lang} />}
                </div>
              </div>
              <label className="-mx-4 flex min-h-tap items-center justify-between gap-3 border-y border-line px-4 py-3 text-ui font-semibold sm:-mx-5 sm:px-5">
                {copy.city}
                <output className="text-body font-semibold text-ink" aria-live="off">{copy.doha}</output>
              </label>
              <div>
                <label className={labelClass}>
                  {copy.pharmacy}
                  <select id="pharmacyId" value={pharmacy} onChange={(event) => setPharmacy(event.target.value)} className={cn(inputClass, 'cursor-pointer')}
                    aria-invalid={pharmacyInvalid || undefined} aria-describedby={pharmacyInvalid ? 'pharmacyId-error' : undefined} required>
                    <option value="" disabled>{copy.choosePharmacy}</option>
                    {account.pharmacies.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
                  </select>
                </label>
                {pharmacyInvalid && <FieldIssue field="pharmacyId" lang={lang} />}
              </div>
            </div>
            {error && <Status id={error} lang={lang} />}
            <Button type="submit" disabled={!hydrated} className="w-full justify-between gap-2 text-body">
              {copy.next}<ArrowRight size={20} className="directional-icon shrink-0" aria-hidden="true" />
            </Button>
          </form>
          <div className="mt-8">
            <MealTimes window={account.window} demo={account.fake} lang={lang} />
          </div>
        </div>
      )}
      {step === 'consent' && (
        <form method="post" onSubmit={save} className="mt-5" aria-busy={pending}>
          <p id="onboarding-data-use" className="text-body text-muted-ink">{copy.dataUse}</p>
          <label className={cn(optionClass, 'mt-3')}>
            <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)}
              aria-describedby="onboarding-data-use" className="mt-1.5 size-5 shrink-0 cursor-pointer accent-brand" disabled={pending} required />
            {copy.consent}
          </label>
          <fieldset disabled={pending} className="mt-8 min-w-0" aria-describedby="onboarding-photo-use">
            <legend className="font-display text-section font-semibold">{copy.photoHeading}</legend>
            <p id="onboarding-photo-use" className="mt-1 text-body text-muted-ink">{copy.photoUse}</p>
            <div className="mt-3 grid gap-2">
              {([[false, copy.deletePhotos], [true, copy.keepPhotos]] as const).map(([value, label]) => (
                <label key={label} className={cn(optionClass, 'items-center')}>
                  <input name="photo-retention" type="radio" checked={keepPhotos === value} onChange={() => setKeepPhotos(value)}
                    className="size-5 shrink-0 cursor-pointer accent-brand" required />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
          {error && <div className="mt-5"><Status id={error} lang={lang} /></div>}
          <div className="mt-6 grid gap-2">
            {consentHelp && <p id="onboarding-consent-help" className="text-ui text-muted-ink">{consentHelp}</p>}
            {needsReload ? (
              <Button onClick={() => window.location.reload()} className="w-full text-body">{copy.retry}</Button>
            ) : (
              <Button type="submit" disabled={!!consentHelp || pending}
                aria-describedby={consentHelp ? 'onboarding-consent-help' : undefined} className="w-full justify-between gap-2 text-body">
                {pending ? copy.saving : copy.save}
                <ArrowRight size={20} className="directional-icon shrink-0" aria-hidden="true" />
              </Button>
            )}
            <Button variant="outline" disabled={pending} onClick={() => { setError(null); go('profile'); }} className="w-full text-body">
              <ArrowLeft size={20} className="directional-icon shrink-0" aria-hidden="true" />{copy.back}
            </Button>
          </div>
        </form>
      )}
      {step === 'saved' && (
        <div className="mt-5">
          <Link href={screenHref('scan', lang)} prefetch={false} className={buttonVariants({ className: 'w-full justify-between gap-2 text-body' })}>
            {copy.scan}<ArrowRight size={20} className="directional-icon shrink-0" aria-hidden="true" />
          </Link>
        </div>
      )}
    </SlideIn>
  );
}

function StepMarker({ lang, step, label }: { lang: ShellLanguage; step: 'profile' | 'consent' | 'saved'; label?: string }) {
  const digits = new Intl.NumberFormat(lang, { numberingSystem: lang === 'ar' ? 'arab' : 'latn' });
  const current = step === 'profile' ? 0 : step === 'consent' ? 1 : 2;
  return (
    <div className="mt-3 flex items-center gap-3">
      <span aria-hidden="true" className="flex items-center gap-1.5">
        {[0, 1].map((index) => (
          <span key={index} className="contents">
            {index > 0 && <span className={cn('h-0.5 w-5 rounded-pill', current > 0 ? 'bg-brand' : 'bg-line')} />}
            <span className={cn('board-figures grid size-8 shrink-0 place-items-center rounded-control border text-ui font-semibold',
              index === current ? 'on-board border-board bg-board text-lamp'
                : index < current ? 'border-brand bg-brand text-paper' : 'border-line-strong bg-surface text-muted-ink')}>
              {index < current ? <CheckPop><Check size={17} /></CheckPop> : digits.format(index + 1)}
            </span>
          </span>
        ))}
      </span>
      {label && <p className="text-ui font-semibold text-muted-ink">{label}</p>}
    </div>
  );
}

export function PatientProfile({ lang, state, demoEnabled, startAtConsent = false }: {
  lang: ShellLanguage; state: OnboardingState; demoEnabled: boolean; startAtConsent?: boolean;
}) {
  if (state.kind === 'ready' && state.pharmacies.length) return <Wizard lang={lang} account={state} startAtConsent={startAtConsent} />;
  const copy = onboardingCopy[lang];
  const wantsSignIn = state.kind === 'sign-in' || state.kind === 'forbidden';
  return (
    <>
      <h1 className="text-title font-semibold">{shellCopy[lang].screens.profile[0]}</h1>
      {wantsSignIn ? <PatientAccess lang={lang} wrongAccount={state.kind === 'forbidden'} demoEnabled={demoEnabled} /> : (
        <div className={panelClass + ' mt-5 space-y-4'}>
          <Status lang={lang} id={state.kind === 'unavailable' ? 'onboarding.loadError' : 'onboarding.noPharmacies'}
            error={state.kind === 'unavailable'} />
          <Link href={screenHref('profile', lang)} onClick={(event) => { event.preventDefault(); window.location.reload(); }}
            className={buttonVariants({ className: 'w-full text-body' })}>{copy.retry}</Link>
        </div>
      )}
    </>
  );
}
