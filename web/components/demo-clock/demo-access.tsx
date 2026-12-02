'use client';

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
    <form action={action} aria-busy={pending} className="grid gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" variant="outline" disabled={pending} aria-describedby={description} className="text-body">
          {pending ? copy.signingIn : copy.tryDemo}
        </Button>
        <StatusTag kind="fake" lang={lang} />
      </div>
      <p id={description} className="text-body text-muted-ink">{copy.sharedDemo}</p>
      {error && <p role="alert" className="text-body text-red-ink">{copy.demoSignInError}</p>}
    </form>
  );
}
