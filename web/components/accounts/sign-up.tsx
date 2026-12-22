'use client';

import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { useActionState, useEffect, useRef, useState } from 'react';
import { signUpPatient } from '../../lib/accounts/actions';
import { accountCopy } from '../../lib/accounts/copy';
import { signInHref } from '../../lib/accounts/roles';
import type { ShellLanguage } from '../../lib/shell/routes';
import { AccessField } from '../ui/access-field';
import { Button, buttonVariants } from '../ui/button';
import { DemoWarning } from './demo-warning';
import { PasswordField } from './password-field';

export function SignUpForm({ lang }: { lang: ShellLanguage }) {
  const copy = accountCopy[lang];
  const [result, action, pending] = useActionState(signUpPatient.bind(null, lang), null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const form = useRef<HTMLFormElement>(null);
  const invalid = result?.kind === 'invalid' ? result.fields : [];

  useEffect(() => {
    if (result?.kind !== 'invalid') return;
    const field = form.current?.elements.namedItem(result.fields[0]);
    if (field instanceof HTMLElement) field.focus();
  }, [result]);

  if (result?.kind === 'sign-in') return <div className="grid gap-4 rounded-panel border border-line bg-surface p-4 sm:p-6">
    <p role="status" className="text-body text-brand-deep">{copy.accountCreated}</p>
    <Link href={signInHref(lang, 'profile')} prefetch={false} className={buttonVariants({ className: 'rounded-pill py-3 text-body' })}>{copy.signIn}</Link>
  </div>;

  return (
    <form ref={form} action={action} noValidate aria-busy={pending} className="space-y-4 rounded-panel border border-line bg-surface p-4 sm:p-6">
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
        <PasswordField lang={lang} autoComplete="new-password" minLength={8}
          aria-invalid={invalid.includes('password') || undefined} aria-describedby="sign-up-password-hint" />
        <p id="sign-up-password-hint" role={invalid.includes('password') ? 'alert' : undefined}
          className={'mt-1 text-body ' + (invalid.includes('password') ? 'text-red-ink' : 'text-muted-ink')}>
          {result?.kind === 'invalid' && result.weakPassword ? copy.weakPassword : copy.passwordMinimum}
        </p>
      </div>
      {(result?.kind === 'email-exists' || result?.kind === 'unavailable') && <p role="alert"
        className="rounded-control bg-amber-surface p-3 text-body text-amber-ink">
        {result.kind === 'unavailable' ? copy.signUpUnavailable : <>
          {copy.emailExists}{' '}
          <Link href={signInHref(lang)} prefetch={false} className="inline-flex min-h-tap items-center font-semibold underline underline-offset-4">{copy.signIn}</Link>
        </>}
      </p>}
      <Button type="submit" disabled={pending} className="w-full rounded-pill py-3 text-body">
        {pending ? copy.creatingAccount : copy.createAccount}
        <ArrowRight size={20} className="directional-icon shrink-0" aria-hidden="true" />
      </Button>
    </form>
  );
}
