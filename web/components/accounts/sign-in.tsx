'use client';

import { ArrowRight, CircleAlert } from 'lucide-react';
import Link from 'next/link';
import { useActionState, useEffect, useId, useRef, useState } from 'react';
import { signIn } from '../../lib/accounts/actions';
import { accountCopy } from '../../lib/accounts/copy';
import type { DestinationId } from '../../lib/accounts/roles';
import { forgetSavedPlan } from '../../lib/offline/client';
import { publicHref, type ShellLanguage } from '../../lib/shell/routes';
import { AccessField } from '../ui/access-field';
import { Button } from '../ui/button';
import { keepFields } from './form';
import { PasswordField } from './password-field';

export function SignInForm({ lang, next, canReset = false }: { lang: ShellLanguage; next?: DestinationId; canReset?: boolean }) {
  const copy = accountCopy[lang];
  const [result, action, pending] = useActionState(signIn.bind(null, lang, next), null);
  const [email, setEmail] = useState('');
  const [keep, setKeep] = useState(true);
  const error = useRef<HTMLParagraphElement>(null);
  const help = useId();
  useEffect(() => { if (result) error.current?.focus(); }, [result]);
  const message = result && {
    'wrong-credentials': copy.wrongCredentials, 'too-many-attempts': copy.tooManyAttempts, waiting: copy.waiting, unavailable: copy.unavailable,
  }[result.kind];

  return (
    <form action={action} onSubmitCapture={forgetSavedPlan} onSubmit={keepFields(action)} aria-busy={pending} className="space-y-4 rounded-panel border border-line bg-surface p-4 sm:p-6">
      {message && <p ref={error} role="alert" tabIndex={-1} className="flex items-start gap-2 rounded-control bg-red-surface p-3 text-body text-red-ink">
        <CircleAlert size={20} aria-hidden="true" className="mt-1 shrink-0" />{message}
      </p>}
      <AccessField label={copy.email} name="email" type="email" dir="ltr" autoComplete="username" value={email} required
        onChange={(event) => setEmail(event.target.value)} />
      <div>
        <PasswordField lang={lang} autoComplete="current-password" />
        {canReset && <Link href={publicHref('/forgot-password', lang)} prefetch={false}
          className="inline-flex min-h-tap items-center text-body font-semibold text-brand underline underline-offset-4">{copy.forgotPassword}</Link>}
      </div>
      <div>
        <label className="flex min-h-tap w-fit cursor-pointer items-center gap-3 text-body font-semibold">
          <input type="checkbox" name="keep" checked={keep} onChange={(event) => setKeep(event.target.checked)}
            aria-describedby={help} className="size-5 shrink-0 accent-brand" />
          {copy.keepSignedIn}
        </label>
        <p id={help} className="text-body text-muted-ink">{copy.keepSignedInHelp}</p>
      </div>
      <Button type="submit" disabled={pending} className="w-full rounded-pill py-3 text-body">
        {pending ? copy.signingIn : copy.signIn}
        <ArrowRight size={20} className="directional-icon shrink-0" aria-hidden="true" />
      </Button>
    </form>
  );
}
