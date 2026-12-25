'use client';

import { useActionState } from 'react';
import { accountCopy } from '../../lib/accounts/copy';
import { savePhone } from '../../lib/accounts/phone-actions';
import type { ShellLanguage } from '../../lib/shell/routes';
import { AccessField } from '../ui/access-field';
import { Button } from '../ui/button';
import { accountPanel, FormMessage, keepFields } from './form';

export function PhoneForm({ phone, lang }: { phone: string | null; lang: ShellLanguage }) {
  const copy = accountCopy[lang].myPhone;
  const [result, action, pending] = useActionState(savePhone, null);
  return <form action={action} onSubmit={keepFields(action)} noValidate aria-busy={pending} className={accountPanel + ' space-y-3'}>
    {result && <FormMessage attempt={result} tone={result.kind === 'saved' || result.kind === 'removed' ? 'done' : undefined}>
      {copy[result.kind]}
    </FormMessage>}
    <div>
      <AccessField key={phone} label={copy.label} name="phone" type="tel" dir="ltr" autoComplete="tel" maxLength={30}
        defaultValue={phone ?? ''} aria-invalid={result?.kind === 'invalid' || undefined} aria-describedby="phone-why" />
      <p id="phone-why" className="mt-1 text-body text-muted-ink">{copy.why}</p>
    </div>
    <div className="flex flex-wrap gap-2">
      <Button type="submit" disabled={pending} className="text-body">{copy.save}</Button>
      {phone && <Button type="submit" name="intent" value="remove" variant="inverse" disabled={pending} className="border border-line text-body">
        {copy.remove}
      </Button>}
    </div>
  </form>;
}
