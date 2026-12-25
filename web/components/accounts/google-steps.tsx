'use client';

import { useActionState, useEffect, useRef, useState } from 'react';
import { accountCopy } from '../../lib/accounts/copy';
import {
  cancelGoogleSignIn, confirmGoogleSignIn, finishGoogleSignIn, replaceGoogleSignIn, type ConfirmResult,
} from '../../lib/accounts/google-actions';
import type { SignUpRole } from '../../lib/accounts/roles';
import type { ShellLanguage } from '../../lib/shell/routes';
import { Button } from '../ui/button';
import { DemoWarning } from './demo-warning';
import { accountPanel, FormMessage, keepFields } from './form';
import { PasswordField } from './password-field';
import { RequestSent, RoleFields } from './role-fields';

const linkButton = 'inline-flex min-h-tap items-center text-body font-semibold text-brand underline underline-offset-4';

function OtherAccount({ lang }: { lang: ShellLanguage }) {
  return <form action={cancelGoogleSignIn.bind(null, lang)}>
    <button type="submit" className={linkButton}>{accountCopy[lang].useAnother}</button>
  </form>;
}

export function GoogleFinish({ lang, name }: { lang: ShellLanguage; name: string }) {
  const copy = accountCopy[lang];
  const [result, action, pending] = useActionState(finishGoogleSignIn.bind(null, lang), null);
  const [role, setRole] = useState<SignUpRole>('patient');
  const done = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (result?.kind === 'requested') done.current?.focus(); }, [result]);
  if (result?.kind === 'requested') return <RequestSent lang={lang} headingRef={done} />;
  const pharmacist = role === 'pharmacist';
  return <div className="space-y-3">
    <form action={action} onSubmit={keepFields(action)} noValidate aria-busy={pending} className={accountPanel + ' space-y-4'}>
      <DemoWarning lang={lang} />
      <RoleFields lang={lang} role={role} setRole={setRole} name={name} invalid={result?.kind === 'invalid' ? result.fields : []} />
      {result?.kind === 'unavailable' && <FormMessage attempt={result}>{copy.signUpUnavailable}</FormMessage>}
      {result?.kind === 'expired' && <FormMessage attempt={result}>{copy.signedOut}</FormMessage>}
      <Button type="submit" disabled={pending} className="w-full rounded-pill py-3 text-body">
        {pharmacist ? pending ? copy.sendingRequest : copy.sendRequest : pending ? copy.creatingAccount : copy.createAccount}
      </Button>
    </form>
    <OtherAccount lang={lang} />
  </div>;
}

function Problem({ result, lang }: { result: ConfirmResult | null; lang: ShellLanguage }) {
  const copy = accountCopy[lang];
  if (!result) return null;
  return <FormMessage attempt={result}>{{
    'wrong-credentials': copy.wrongCurrent, 'too-many-attempts': copy.tooManyAttempts, invalid: copy.passwordMinimum,
    'weak-password': copy.weakPassword, 'same-password': copy.samePassword, expired: copy.signedOut, unavailable: copy.unavailable,
  }[result.kind]}</FormMessage>;
}

export function GoogleConfirm({ lang, email }: { lang: ShellLanguage; email: string }) {
  const copy = accountCopy[lang];
  const [replacing, setReplacing] = useState(false);
  const [confirmed, confirm, confirming] = useActionState(confirmGoogleSignIn.bind(null, lang), null);
  const [replaced, replace, saving] = useActionState(replaceGoogleSignIn.bind(null, lang), null);
  // A password manager needs the email to know which saved password this is.
  const login = <input type="text" name="username" autoComplete="username" value={email} readOnly tabIndex={-1} aria-hidden="true" className="sr-only" />;
  return <div className="space-y-3">
    <section className={accountPanel + ' space-y-4'}>
      <p className="text-body"><bdi dir="ltr" className="font-semibold wrap-anywhere">{email}</bdi></p>
      {replacing ? <form key="replace" action={replace} onSubmit={keepFields(replace)} noValidate aria-busy={saving} className="space-y-3">
        <p className="text-body text-muted-ink">{copy.replaceIntro}</p>
        <Problem result={replaced} lang={lang} />
        {login}
        <div>
          <PasswordField lang={lang} label={copy.newPassword} name="newPassword" autoComplete="new-password" minLength={8} aria-describedby="new-password-hint" />
          <p id="new-password-hint" className="mt-1 text-body text-muted-ink">{copy.passwordMinimum}</p>
        </div>
        <Button type="submit" disabled={saving} className="w-full rounded-pill py-3 text-body">{saving ? copy.saving : copy.resetSave}</Button>
      </form> : <form key="confirm" action={confirm} onSubmit={keepFields(confirm)} noValidate aria-busy={confirming} className="space-y-3">
        <p className="text-body text-muted-ink">{copy.confirmIntro}</p>
        <Problem result={confirmed} lang={lang} />
        {login}
        <PasswordField lang={lang} autoComplete="current-password" />
        <Button type="submit" disabled={confirming} className="w-full rounded-pill py-3 text-body">{confirming ? copy.signingIn : copy.continue}</Button>
        <button type="button" onClick={() => setReplacing(true)} className={linkButton}>{copy.unknownPassword}</button>
      </form>}
    </section>
    <OtherAccount lang={lang} />
  </div>;
}
