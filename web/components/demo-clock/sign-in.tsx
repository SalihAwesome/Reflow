'use client';

import { useActionState } from 'react';
import { Message } from '../../lib/messages';
import type { ShellLanguage } from '../../lib/shell/routes';
import { Button } from '../ui/button';
import { demoCopy } from './copy';

type SignInError = 'demoClock.signInError' | 'demoClock.unavailable' | null;

export function DemoSignIn({ lang, signIn }: {
  lang: ShellLanguage;
  signIn: (state: SignInError, form: FormData) => Promise<SignInError>;
}) {
  const copy = demoCopy[lang];
  const [error, action, pending] = useActionState(signIn, null);
  const inputClass = 'min-h-tap rounded-control border border-line px-3 text-ui';
  return (
    <form action={action} aria-busy={pending}
      className="grid max-w-patient gap-4 rounded-panel border border-line bg-surface p-5 sm:p-6">
      <p className="text-ui text-muted-ink">{copy.signInHelp}</p>
      <label className="grid gap-1 text-ui font-semibold">
        {copy.email}
        <input name="email" type="email" dir="ltr" autoComplete="username" className={inputClass} required />
      </label>
      <label className="grid gap-1 text-ui font-semibold">
        {copy.password}
        <input name="password" type="password" autoComplete="current-password" className={inputClass} required />
      </label>
      {error && <p role="alert" className="text-ui text-red-ink"><Message id={error} lang={lang} params={{}} /></p>}
      <Button type="submit" disabled={pending} className="justify-self-start">
        {pending ? copy.signingIn : copy.signIn}
      </Button>
    </form>
  );
}
