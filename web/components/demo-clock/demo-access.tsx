'use client';

import { ArrowRight } from 'lucide-react';
import { useActionState, useId } from 'react';
import type { ShellLanguage } from '../../lib/shell/routes';
import { StatusTag } from '../shell/status-tag';
import { Button } from '../ui/button';
import { demoCopy } from './copy';

export function DemoAccess({ lang, signInAction }: {
  lang: ShellLanguage; signInAction: (state: string | null, form: FormData) => Promise<string | null>;
}) {
  const copy = demoCopy[lang];
  const description = useId();
  const [error, action, pending] = useActionState(signInAction, null);
  return (
    <form action={action} aria-busy={pending} className="@container flex flex-wrap items-center justify-between gap-x-4 gap-y-3 rounded-panel bg-brand-soft px-5 py-4">
      <div id={description} className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <StatusTag kind="fake" lang={lang} />
        <p className="text-body text-brand-deep">{copy.sharedDemo}</p>
      </div>
      <Button type="submit" disabled={pending} aria-describedby={description}
        className="rounded-pill bg-brand-deep px-5 text-body hover:bg-brand w-full @2xl:w-auto">
        {pending ? copy.signingIn : copy.tryDemo}
        <ArrowRight className="directional-icon shrink-0" size={19} aria-hidden="true" />
      </Button>
      {error && <p role="alert" className="w-full text-body text-red-ink">{copy.demoSignInError}</p>}
    </form>
  );
}
