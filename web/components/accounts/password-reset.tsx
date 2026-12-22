'use client';

import Link from 'next/link';
import { useActionState, useEffect, useState } from 'react';
import { requestPasswordReset, resetPassword } from '../../lib/accounts/actions';
import { accountCopy } from '../../lib/accounts/copy';
import { publicHref, type ShellLanguage } from '../../lib/shell/routes';
import { AccessField } from '../ui/access-field';
import { Button, buttonVariants } from '../ui/button';
import { accountPanel, FormMessage, keepFields } from './form';
import { PasswordField } from './password-field';

export function ForgotPasswordForm({ lang }: { lang: ShellLanguage }) {
  const copy = accountCopy[lang];
  const [result, action, pending] = useActionState(requestPasswordReset.bind(null, lang), null);
  const problem = result && result.kind !== 'sent' && {
    invalid: copy.emailError, 'too-many-attempts': copy.tooManyAttempts, unavailable: copy.linkUnavailable,
  }[result.kind];
  return <form action={action} onSubmit={keepFields(action)} noValidate aria-busy={pending} className={accountPanel + ' space-y-4'}>
    {result?.kind === 'sent' && <FormMessage tone="done" attempt={result}>{copy.linkSent}</FormMessage>}
    {problem && <FormMessage attempt={result}>{problem}</FormMessage>}
    <AccessField label={copy.email} name="email" type="email" dir="ltr" autoComplete="username" required
      aria-invalid={result?.kind === 'invalid' || undefined} />
    <Button type="submit" disabled={pending} className="w-full rounded-pill py-3 text-body">{pending ? copy.sendingLink : copy.sendLink}</Button>
  </form>;
}

type RecoveryLink = { kind: 'reading' } | { kind: 'expired' } | { kind: 'ready'; token: string };

// The mail link puts the token behind the # sign, which only the browser can read. The address bar gives it up at once.
function readRecoveryLink(): RecoveryLink {
  const hash = new URLSearchParams(window.location.hash.slice(1));
  window.history.replaceState(null, '', window.location.pathname);
  const token = hash.get('access_token');
  return token && hash.get('type') === 'recovery' ? { kind: 'ready', token } : { kind: 'expired' };
}

export function ResetPasswordForm({ lang, canAskAgain }: { lang: ShellLanguage; canAskAgain: boolean }) {
  const [link, setLink] = useState<RecoveryLink>({ kind: 'reading' });
  useEffect(() => {
    const timer = setTimeout(() => setLink(readRecoveryLink()), 0);
    return () => clearTimeout(timer);
  }, []);
  if (link.kind === 'reading') return null;
  return link.kind === 'ready' ? <NewPassword lang={lang} token={link.token} canAskAgain={canAskAgain} /> : <ExpiredLink lang={lang} canAskAgain={canAskAgain} />;
}

function ExpiredLink({ lang, canAskAgain }: { lang: ShellLanguage; canAskAgain: boolean }) {
  const copy = accountCopy[lang];
  return <section className={accountPanel + ' grid gap-4'}>
    <FormMessage>{copy.resetExpired}</FormMessage>
    <Link href={publicHref(canAskAgain ? '/forgot-password' : '/sign-in', lang)} prefetch={false}
      className={buttonVariants({ className: 'justify-self-start text-body' })}>{canAskAgain ? copy.resetAgain : copy.backToSignIn}</Link>
  </section>;
}

function NewPassword({ lang, token, canAskAgain }: { lang: ShellLanguage; token: string; canAskAgain: boolean }) {
  const copy = accountCopy[lang];
  const [result, action, pending] = useActionState(resetPassword.bind(null, lang, token), null);
  if (result?.kind === 'expired') return <ExpiredLink lang={lang} canAskAgain={canAskAgain} />;
  return <form action={action} onSubmit={keepFields(action)} noValidate aria-busy={pending} className={accountPanel + ' space-y-4'}>
    {result && <FormMessage attempt={result}>{{
      short: copy.passwordMinimum, 'weak-password': copy.weakPassword, 'same-password': copy.samePassword,
      demo: copy.demoSettings, unavailable: copy.resetUnavailable,
    }[result.kind]}</FormMessage>}
    <div>
      <PasswordField lang={lang} label={copy.newPassword} autoComplete="new-password" minLength={8} aria-describedby="reset-password-hint" />
      <p id="reset-password-hint" className="mt-1 text-body text-muted-ink">{copy.passwordMinimum}</p>
    </div>
    <Button type="submit" disabled={pending} className="w-full rounded-pill py-3 text-body">{pending ? copy.saving : copy.resetSave}</Button>
  </form>;
}
