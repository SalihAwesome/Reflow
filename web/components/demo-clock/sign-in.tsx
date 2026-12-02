'use client';

import { useActionState } from 'react';
import { Message } from '../../lib/messages';
import type { ShellLanguage } from '../../lib/shell/routes';
import { Button } from '../ui/button';
import { demoCopy } from './copy';
import { DemoAccess } from './demo-access';

type SignInError = 'demoClock.signInError' | 'demoClock.unavailable' | null;

export function DemoSignIn({ lang, signIn, demoAction, admin = false }: {
  lang: ShellLanguage;
  signIn: (state: SignInError, form: FormData) => Promise<SignInError>;
  demoAction?: (state: string | null, form: FormData) => Promise<SignInError>;
  admin?: boolean;
}) {
  const copy = demoCopy[lang];
  const [error, action, pending] = useActionState(signIn, null);
  const textClass = admin ? 'text-ui' : 'text-body';
  const inputClass = 'min-h-tap w-full min-w-0 rounded-control border border-line-strong bg-paper px-3 text-body font-normal text-ink';
  return (
    <div className="grid max-w-patient grid-cols-1 gap-4">
      <form action={action} aria-busy={pending}
        className="grid grid-cols-1 gap-4 rounded-panel border border-line bg-surface p-5 sm:p-6">
        {admin && <p className="text-ui text-muted-ink">{copy.signInHelp}</p>}
        <label className={'grid gap-1 font-semibold ' + textClass}>
          {copy.email}
          <input name="email" type="email" dir="ltr" autoComplete="username" className={inputClass} required />
        </label>
        <label className={'grid gap-1 font-semibold ' + textClass}>
          {copy.password}
          <input name="password" type="password" autoComplete="current-password" className={inputClass} required />
        </label>
        {error && <p role="alert" className={'text-red-ink ' + textClass}><Message id={error} lang={lang} params={{}} /></p>}
        <Button type="submit" disabled={pending} className={'justify-self-start ' + textClass}>
          {pending ? copy.signingIn : copy.signIn}
        </Button>
      </form>
      {demoAction && <div className="border-t border-line pt-4"><DemoAccess lang={lang} signInAction={demoAction} /></div>}
    </div>
  );
}
