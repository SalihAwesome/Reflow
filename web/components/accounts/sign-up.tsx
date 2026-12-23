'use client';

import Link from 'next/link';
import { ArrowRight, CircleCheck } from 'lucide-react';
import { useActionState, useEffect, useRef, useState } from 'react';
import { signUp, type SignUpField } from '../../lib/accounts/actions';
import { accountCopy } from '../../lib/accounts/copy';
import { signInHref, signUpRoles, type DestinationId, type SignUpRole } from '../../lib/accounts/roles';
import { forgetSavedPlan } from '../../lib/offline/client';
import type { ShellLanguage } from '../../lib/shell/routes';
import { cn } from '../../lib/utils';
import { AccessField } from '../ui/access-field';
import { Button, buttonVariants } from '../ui/button';
import { DemoWarning } from './demo-warning';
import { accountPanel, FormMessage, keepFields } from './form';
import { PasswordField } from './password-field';

export function SignUpForm({ lang, next, role: initialRole = 'patient' }: { lang: ShellLanguage; next?: DestinationId; role?: SignUpRole }) {
  const copy = accountCopy[lang];
  const [result, action, pending] = useActionState(signUp.bind(null, lang, next), null);
  const [role, setRole] = useState(initialRole);
  const form = useRef<HTMLFormElement>(null);
  const done = useRef<HTMLHeadingElement>(null);
  const invalid = result?.kind === 'invalid' ? result.fields : [];
  const pharmacist = role === 'pharmacist';

  useEffect(() => {
    if (result?.kind === 'requested') done.current?.focus();
    if (result?.kind !== 'invalid') return;
    const field = form.current?.elements.namedItem(result.fields[0]);
    if (field instanceof HTMLElement) field.focus();
  }, [result]);

  if (result?.kind === 'requested') return <section className={accountPanel + ' grid gap-3'}>
    <h2 ref={done} tabIndex={-1} className="flex items-center gap-2 text-section font-bold text-brand-deep">
      <CircleCheck size={24} aria-hidden="true" className="shrink-0 text-green-ink" />{copy.requestedTitle}
    </h2>
    <p className="text-body text-muted-ink">{copy.requested}</p>
    <Link href={signInHref(lang)} prefetch={false} className={buttonVariants({ className: 'justify-self-start text-body' })}>{copy.backToSignIn}</Link>
  </section>;

  if (result?.kind === 'sign-in') return <div className={accountPanel + ' grid gap-4'}>
    <p role="status" className="text-body text-brand-deep">{copy.accountCreated}</p>
    <Link href={signInHref(lang, next)} prefetch={false} className={buttonVariants({ className: 'rounded-pill py-3 text-body' })}>{copy.signIn}</Link>
  </div>;

  const checked = (field: SignUpField) => ({
    'aria-invalid': invalid.includes(field) || undefined, 'aria-describedby': invalid.includes(field) ? `sign-up-${field}-error` : undefined,
  });
  const problem = (field: SignUpField, message: string) => invalid.includes(field)
    && <p id={`sign-up-${field}-error`} role="alert" className="text-body text-red-ink">{message}</p>;

  return (
    <form ref={form} action={action} onSubmitCapture={forgetSavedPlan} onSubmit={keepFields(action)} noValidate aria-busy={pending} className={accountPanel + ' space-y-4'}>
      <DemoWarning lang={lang} />
      <fieldset className="grid gap-2">
        <legend className="mb-2 text-body font-semibold">{copy.roleQuestion}</legend>
        {signUpRoles.map((option) => <label key={option} className={cn(
          'flex min-h-tap cursor-pointer items-start gap-3 rounded-control border p-3 text-body has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand',
          role === option ? 'border-brand bg-brand-soft' : 'border-line hover:border-brand',
        )}>
          <input type="radio" name="role" value={option} checked={role === option} onChange={() => setRole(option)} className="mt-1 size-5 shrink-0 accent-brand" />
          <span className="min-w-0">
            <span className="block font-semibold">{copy.roles[option][0]}</span>
            <span className="block text-muted-ink">{copy.roles[option][1]}</span>
          </span>
        </label>)}
      </fieldset>
      <div>
        <AccessField label={copy.name} name="name" autoComplete="name" dir="auto" maxLength={120} required {...checked('name')} />
        {problem('name', copy.nameError)}
      </div>
      {pharmacist && <>
        <div>
          <AccessField label={copy.workplace} name="workplace" autoComplete="organization" dir="auto" maxLength={120} required {...checked('workplace')} />
          {problem('workplace', copy.workplaceError)}
        </div>
        <div>
          <AccessField label={copy.licence} name="licence" autoComplete="off" dir="ltr" maxLength={120} required {...checked('licence')} />
          {problem('licence', copy.licenceError)}
        </div>
      </>}
      <div>
        <AccessField label={copy.email} name="email" type="email" dir="ltr" autoComplete="username" required {...checked('email')} />
        {problem('email', copy.emailError)}
      </div>
      <div>
        <PasswordField lang={lang} autoComplete="new-password" minLength={8}
          aria-invalid={invalid.includes('password') || undefined} aria-describedby="sign-up-password-hint" />
        <p id="sign-up-password-hint" role={invalid.includes('password') ? 'alert' : undefined}
          className={'mt-1 text-body ' + (invalid.includes('password') ? 'text-red-ink' : 'text-muted-ink')}>
          {result?.kind === 'invalid' && result.weakPassword ? copy.weakPassword : copy.passwordMinimum}
        </p>
      </div>
      {result?.kind === 'unavailable' && <FormMessage attempt={result}>{copy.signUpUnavailable}</FormMessage>}
      {result?.kind === 'email-exists' && <FormMessage attempt={result}>
        {copy.emailExists}{' '}
        <Link href={signInHref(lang, next)} prefetch={false} className="font-semibold underline underline-offset-4">{copy.signIn}</Link>
      </FormMessage>}
      <Button type="submit" disabled={pending} className="w-full rounded-pill py-3 text-body">
        {pharmacist ? pending ? copy.sendingRequest : copy.sendRequest : pending ? copy.creatingAccount : copy.createAccount}
        <ArrowRight size={20} className="directional-icon shrink-0" aria-hidden="true" />
      </Button>
    </form>
  );
}
