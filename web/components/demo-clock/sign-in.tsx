'use client';

import { useActionState } from 'react';
import { ArrowRight } from 'lucide-react';
import { Message } from '../../lib/messages';
import type { ShellLanguage } from '../../lib/shell/routes';
import { AccessField } from '../ui/access-field';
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
  return (
    <div className="grid max-w-patient gap-5">
      <form action={action} aria-busy={pending}
        className="grid min-w-0 gap-4 rounded-panel border border-line bg-surface p-4 sm:p-6">
        {admin && <p className="text-ui text-muted-ink">{copy.signInHelp}</p>}
        <AccessField label={copy.email} compact={admin} name="email" type="email" dir="ltr" autoComplete="username" required />
        <AccessField label={copy.password} compact={admin} name="password" type="password" autoComplete="current-password" required />
        {error && <p role="alert" className={'text-red-ink ' + textClass}><Message id={error} lang={lang} params={{}} /></p>}
        <Button type="submit" disabled={pending} className={'rounded-pill py-3 ' + textClass}>
          {pending ? copy.signingIn : copy.signIn}
          <ArrowRight size={20} className="directional-icon shrink-0" aria-hidden="true" />
        </Button>
      </form>
      {demoAction && <DemoAccess lang={lang} signInAction={demoAction} />}
    </div>
  );
}
