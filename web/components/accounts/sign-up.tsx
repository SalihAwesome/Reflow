'use client';

import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { useActionState, useEffect, useRef, useState } from 'react';
import { signUp } from '../../lib/accounts/actions';
import { accountCopy } from '../../lib/accounts/copy';
import { signInHref, type DestinationId, type SignUpRole } from '../../lib/accounts/roles';
import { forgetSavedPlan } from '../../lib/offline/client';
import type { ShellLanguage } from '../../lib/shell/routes';
import { AccessField } from '../ui/access-field';
import { Button, buttonVariants } from '../ui/button';
import { DemoWarning } from './demo-warning';
import { accountPanel, FormMessage, keepFields } from './form';
import { PasswordField } from './password-field';
import { fieldProblem, fieldState, RequestSent, RoleFields } from './role-fields';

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

  if (result?.kind === 'requested') return <RequestSent lang={lang} headingRef={done} />;

  if (result?.kind === 'sign-in') return <div className={accountPanel + ' grid gap-4'}>
    <p role="status" className="text-body text-brand-deep">{copy.accountCreated}</p>
    <Link href={signInHref(lang, next)} prefetch={false} className={buttonVariants({ className: 'rounded-pill py-3 text-body' })}>{copy.signIn}</Link>
  </div>;

  const checked = fieldState(invalid);
  const problem = fieldProblem(invalid);

  return (
    <form ref={form} action={action} onSubmitCapture={forgetSavedPlan} onSubmit={keepFields(action)} noValidate aria-busy={pending} className={accountPanel + ' space-y-4'}>
      <DemoWarning lang={lang} />
      <RoleFields lang={lang} role={role} setRole={setRole} invalid={invalid} />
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
      {result?.kind === 'too-many-attempts' && <FormMessage attempt={result}>{copy.tooManyAttempts}</FormMessage>}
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
