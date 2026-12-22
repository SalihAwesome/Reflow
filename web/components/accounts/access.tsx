'use client';

import { useActionState } from 'react';
import type { ManagedPharmacy, PharmacistRequest } from '../../lib/accounts/access';
import { decideRequest, savePharmacyPhone } from '../../lib/accounts/access-actions';
import { accountCopy } from '../../lib/accounts/copy';
import type { ShellLanguage } from '../../lib/shell/routes';
import { AccessField } from '../ui/access-field';
import { Button } from '../ui/button';
import { accountPanel, FormMessage, keepFields } from './form';

function RequestCard({ request, pharmacies, lang }: { request: PharmacistRequest; pharmacies: ManagedPharmacy[]; lang: ShellLanguage }) {
  const copy = accountCopy[lang];
  const [result, action, pending] = useActionState(decideRequest.bind(null, request.id), null);
  const requested = new Date(request.requestedAt).toLocaleDateString(lang === 'ar' ? 'ar-QA' : 'en-GB', { dateStyle: 'medium', timeZone: 'Asia/Qatar' });
  const facts = [[copy.workplace, request.workplace], [copy.licence, request.licence], [copy.email, request.email], [copy.requestedOn, requested]];
  return <li className={accountPanel + ' space-y-4'}>
    <h3 className="text-section font-bold wrap-anywhere"><bdi>{request.name}</bdi></h3>
    <dl className="grid gap-3 text-ui sm:grid-cols-2">
      {facts.map(([label, value]) => <div key={label} className="min-w-0">
        <dt className="text-muted-ink">{label}</dt><dd className="font-semibold wrap-anywhere"><bdi>{value}</bdi></dd>
      </div>)}
    </dl>
    {result && result.kind !== 'saved' && <FormMessage attempt={result}>{copy.accessError}</FormMessage>}
    <form action={action} onSubmit={keepFields(action)} aria-busy={pending} className="flex flex-wrap items-end gap-3">
      <label className="grid min-w-0 flex-1 gap-1.5 text-ui font-semibold">
        {copy.approveFor}
        <select name="pharmacy" required className="min-h-tap w-full rounded-control border border-muted-ink/70 bg-paper px-3 font-normal">
          {pharmacies.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </select>
      </label>
      <Button type="submit" name="decision" value="approve" disabled={pending || pharmacies.length === 0}>{copy.approve}</Button>
    </form>
    <details>
      <summary className="min-h-tap w-fit cursor-pointer py-3 text-ui font-semibold text-red-ink">{copy.reject}</summary>
      <form action={action} onSubmit={keepFields(action)} className="grid justify-items-start gap-3">
        <p className="text-ui text-muted-ink">{copy.rejectHelp}</p>
        <Button type="submit" name="decision" value="reject" disabled={pending} className="bg-red-ink hover:bg-red-ink/90 active:bg-red-ink/90">{copy.rejectConfirm}</Button>
      </form>
    </details>
  </li>;
}

function PharmacyCard({ pharmacy, lang }: { pharmacy: ManagedPharmacy; lang: ShellLanguage }) {
  const copy = accountCopy[lang];
  const [result, action, pending] = useActionState(savePharmacyPhone.bind(null, pharmacy.id), null);
  const hint = 'pharmacy-phone-' + pharmacy.id;
  return <li className={accountPanel}>
    <form action={action} onSubmit={keepFields(action)} noValidate aria-busy={pending} className="space-y-3">
      <h3 className="text-section font-bold wrap-anywhere"><bdi>{pharmacy.name}</bdi></h3>
      {result && <FormMessage tone={result.kind === 'saved' ? 'done' : 'error'} attempt={result}>
        {{ saved: copy.phoneSaved, invalid: copy.phoneError, unavailable: copy.accessError }[result.kind]}
      </FormMessage>}
      <div>
        <AccessField label={copy.phone} name="phone" type="tel" dir="ltr" autoComplete="off" defaultValue={pharmacy.phone ?? ''}
          aria-describedby={hint} aria-invalid={result?.kind === 'invalid' || undefined} />
        <p id={hint} className="mt-1 text-ui text-muted-ink">{copy.phoneHelp}</p>
      </div>
      <Button type="submit" disabled={pending}>{pending ? copy.saving : copy.save}</Button>
    </form>
  </li>;
}

export function AccessLists({ requests, pharmacies, lang }: { requests: PharmacistRequest[]; pharmacies: ManagedPharmacy[]; lang: ShellLanguage }) {
  const copy = accountCopy[lang];
  const empty = accountPanel + ' text-ui text-muted-ink';
  return <div className="space-y-8">
    <section aria-labelledby="access-requests" className="space-y-3">
      <h2 id="access-requests" className="text-section font-bold">{copy.requests}</h2>
      {requests.length === 0 ? <p className={empty}>{copy.noRequests}</p>
        : <ul className="space-y-3">{requests.map((request) => <RequestCard key={request.id} request={request} pharmacies={pharmacies} lang={lang} />)}</ul>}
    </section>
    <section aria-labelledby="access-pharmacies" className="space-y-3">
      <h2 id="access-pharmacies" className="text-section font-bold">{copy.pharmacies}</h2>
      {pharmacies.length === 0 ? <p className={empty}>{copy.noPharmacies}</p>
        : <ul className="space-y-3">{pharmacies.map((pharmacy) => <PharmacyCard key={pharmacy.id} pharmacy={pharmacy} lang={lang} />)}</ul>}
    </section>
  </div>;
}
