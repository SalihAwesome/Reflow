'use client';

import Link from 'next/link';
import { Trash2 } from 'lucide-react';
import { useActionState, useEffect, useRef } from 'react';
import { accountCopy } from '../../lib/accounts/copy';
import type { Account } from '../../lib/accounts/server';
import { changePassword, deleteAccount, renameAccount, type SettingsResult } from '../../lib/accounts/settings';
import { historyHref, type ShellLanguage } from '../../lib/shell/routes';
import { AccessField } from '../ui/access-field';
import { Button } from '../ui/button';
import { accountPanel, FormMessage, keepFields } from './form';
import { GoogleButton } from './google-button';
import { PasswordField } from './password-field';

type Failure = Exclude<SettingsResult['kind'], 'saved'>;

function settingsProblem(kind: Failure, lang: ShellLanguage, own: Partial<Record<Failure, string>>) {
  const copy = accountCopy[lang];
  return own[kind] ?? {
    invalid: copy.settingsError, demo: copy.demoSettings, 'wrong-credentials': copy.wrongCurrent, 'too-many-attempts': copy.tooManyAttempts,
    'weak-password': copy.weakPassword, 'same-password': copy.samePassword, 'google-again': copy.googleAgain, 'signed-out': copy.signedOut, unavailable: copy.settingsError,
  }[kind];
}

function Result({ result, lang, saved, own = {} }: { result: SettingsResult | null; lang: ShellLanguage; saved?: string; own?: Partial<Record<Failure, string>> }) {
  if (!result) return null;
  return result.kind === 'saved' ? <FormMessage tone="done" attempt={result}>{saved}</FormMessage>
    : <FormMessage attempt={result}>{settingsProblem(result.kind, lang, own)}</FormMessage>;
}

// A password manager needs the email to know which saved password this form changes.
function LoginHint({ email }: { email: string | null }) {
  return email && <input type="text" name="username" autoComplete="username" value={email} readOnly tabIndex={-1} aria-hidden="true" className="sr-only" />;
}

function NameForm({ account, lang }: { account: Account; lang: ShellLanguage }) {
  const copy = accountCopy[lang];
  const [result, action, pending] = useActionState(renameAccount, null);
  const seen = { patient: copy.nameSeen, caregiver: copy.nameSeenCaregiver, pharmacist: copy.nameSeenStaff, admin: null }[account.role];
  return <form action={action} onSubmit={keepFields(action)} noValidate aria-busy={pending} className="space-y-3">
    <Result result={result} lang={lang} saved={copy.nameSaved} own={{ invalid: copy.nameError }} />
    <div>
      <AccessField label={copy.yourName} name="name" autoComplete="name" dir="auto" maxLength={120} defaultValue={account.name} required
        aria-invalid={result?.kind === 'invalid' || undefined} aria-describedby={seen ? 'account-name-hint' : undefined} />
      {seen && <p id="account-name-hint" className="mt-1 text-body text-muted-ink">{seen}</p>}
    </div>
    <Button type="submit" disabled={pending} className="text-body">{pending ? copy.saving : copy.save}</Button>
  </form>;
}

function PasswordForm({ account, lang }: { account: Account; lang: ShellLanguage }) {
  const copy = accountCopy[lang];
  const [result, action, pending] = useActionState(changePassword, null);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => { if (result?.kind === 'saved') form.current?.reset(); }, [result]);
  return <form ref={form} action={action} onSubmit={keepFields(action)} noValidate aria-busy={pending} className="space-y-3">
    <h2 className="text-section font-bold">{copy.changePassword}</h2>
    <p className="text-body text-muted-ink">{copy.changePasswordHelp}</p>
    <Result result={result} lang={lang} saved={copy.passwordSaved} own={{ invalid: copy.passwordMinimum }} />
    <LoginHint email={account.email} />
    <PasswordField lang={lang} label={copy.currentPassword} autoComplete="current-password" />
    <div>
      <PasswordField lang={lang} label={copy.newPassword} name="newPassword" autoComplete="new-password" minLength={8} aria-describedby="new-password-hint" />
      <p id="new-password-hint" className="mt-1 text-body text-muted-ink">{copy.passwordMinimum}</p>
    </div>
    <Button type="submit" disabled={pending} className="text-body">{pending ? copy.saving : copy.changePassword}</Button>
  </form>;
}

function DeleteForm({ role, email, lang, password, google }: {
  role: 'patient' | 'caregiver'; email: string | null; lang: ShellLanguage; password: boolean; google: boolean;
}) {
  const copy = accountCopy[lang];
  const [result, action, pending] = useActionState(deleteAccount.bind(null, lang), null);
  return <details className={accountPanel}>
    <summary className="min-h-tap cursor-pointer py-2 text-section font-bold text-red-ink">{copy.deleteAccount}</summary>
    <form action={action} onSubmit={keepFields(action)} noValidate aria-busy={pending} className="space-y-3 pt-2">
      <p className="text-body">{role === 'patient' ? copy.deletePatient : copy.deleteCaregiver}</p>
      {role === 'patient' && <Link href={historyHref(lang)} prefetch={false}
        className="inline-flex min-h-tap items-center text-body font-semibold text-brand-deep underline underline-offset-4">{copy.deletePrint}</Link>}
      <Result result={result} lang={lang} own={{ invalid: copy.deleteTick, unavailable: copy.deleteError }} />
      {password ? <>
        <LoginHint email={email} />
        <PasswordField lang={lang} label={copy.currentPassword} autoComplete="current-password" />
      </> : google && result?.kind === 'google-again' && <GoogleButton lang={lang} next="account" />}
      <label className="flex min-h-tap w-fit cursor-pointer items-center gap-3 text-body font-semibold">
        <input type="checkbox" name="understood" className="size-5 shrink-0 accent-brand" />{copy.deleteUnderstood}
      </label>
      <Button type="submit" disabled={pending} className="bg-red-ink text-body hover:bg-red-ink/90 active:bg-red-ink/90">
        <Trash2 size={20} aria-hidden="true" className="shrink-0" />{pending ? copy.deleting : copy.deleteConfirm}
      </Button>
    </form>
  </details>;
}

export function AccountSettings({ account, lang, password = true, google = false }: {
  account: Account; lang: ShellLanguage; password?: boolean; google?: boolean;
}) {
  const copy = accountCopy[lang];
  const personal = account.role === 'patient' || account.role === 'caregiver' ? account.role : null;
  return <div className="space-y-4">
    <section className={accountPanel + ' space-y-4'}>
      {account.demo && <p className="rounded-control bg-fake-surface p-3 text-body text-fake-ink">{copy.demoSettings}</p>}
      {account.demo && <p className="text-body"><span className="block text-muted-ink">{copy.yourName}</span><bdi className="font-semibold">{account.name}</bdi></p>}
      {!account.demo && <NameForm account={account} lang={lang} />}
      {account.email && <p className="text-body">
        <span className="block text-muted-ink">{copy.email}</span><bdi dir="ltr" className="font-semibold wrap-anywhere">{account.email}</bdi>
      </p>}
    </section>
    {!account.demo && <section className={accountPanel}>
      {password ? <PasswordForm account={account} lang={lang} /> : <p className="text-body">{copy.googleOnly}</p>}
    </section>}
    {!account.demo && personal && <DeleteForm role={personal} email={account.email} lang={lang} password={password} google={google} />}
    {account.role === 'pharmacist' && <p className="text-body text-muted-ink">{copy.staffChanges}</p>}
  </div>;
}
