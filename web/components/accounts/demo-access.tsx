'use client';

import { useActionState } from 'react';
import { signInDemo } from '../../lib/accounts/actions';
import { forgetSavedPlan } from '../../lib/offline/client';
import { accountCopy } from '../../lib/accounts/copy';
import type { DestinationId } from '../../lib/accounts/roles';
import type { DemoRole } from '../../lib/accounts/server';
import type { ShellLanguage } from '../../lib/shell/routes';
import { StatusTag } from '../shell/status-tag';
import { Button } from '../ui/button';

const everyRole: readonly DemoRole[] = ['patient', 'caregiver', 'pharmacist'];

export function DemoAccess({ lang, next, roles = everyRole }: {
  lang: ShellLanguage; next?: DestinationId; roles?: readonly DemoRole[];
}) {
  const copy = accountCopy[lang];
  const [result, action, pending] = useActionState(signInDemo.bind(null, lang, next), null);
  return (
    <form action={action} onSubmitCapture={forgetSavedPlan} aria-busy={pending} aria-labelledby="demo-access-heading"
      className="@container grid gap-3 rounded-panel bg-brand-soft p-5">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 id="demo-access-heading" className="text-section font-bold text-brand-deep">{copy.demoTitle}</h2>
        <StatusTag kind="fake" lang={lang} />
      </div>
      <p className="text-body text-brand-deep">{copy.demoIntro} {roles.length > 1 && copy.demoChoice}</p>
      <div className="grid gap-2 @md:grid-flow-col @md:auto-cols-fr">
        {roles.map((role) => <Button key={role} type="submit" name="role" value={role} disabled={pending}
          className="rounded-pill bg-brand-deep px-5 text-body hover:bg-brand">{copy.demoRoles[role]}</Button>)}
      </div>
      {result && <p role="alert" className="text-body text-red-ink">{copy.demoError}</p>}
    </form>
  );
}
