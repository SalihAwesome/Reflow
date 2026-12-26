import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { accountPanel } from '../../../components/accounts/form';
import { AccountSettings } from '../../../components/accounts/settings';
import { ShellFrame } from '../../../components/shell/frame';
import { SessionStarted } from '../../../components/shell/session-started';
import { SignOutForm } from '../../../components/shell/sign-out-form';
import { buttonVariants } from '../../../components/ui/button';
import { accountCopy } from '../../../lib/accounts/copy';
import { googleOffered } from '../../../lib/accounts/google';
import { accountLogin } from '../../../lib/accounts/login';
import { destinationHref } from '../../../lib/accounts/roles';
import { readAccountDetails, requireRole } from '../../../lib/accounts/server';
import { isShellLanguage } from '../../../lib/shell/routes';
import { readSupabaseAccessToken } from '../../../lib/supabase/session';
import { pageMetadata } from '../../../lib/shell/page-metadata';

export const generateMetadata = pageMetadata('/account');

export default async function AccountPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isShellLanguage(lang)) notFound();
  const account = await readAccountDetails().catch(() => null);
  if (!account) await requireRole(lang, 'account');
  const copy = accountCopy[lang];
  const token = account && !account.demo ? await readSupabaseAccessToken() : undefined;
  // When this cannot load, the page asks for a password, as it does for almost everyone.
  const login = token ? await accountLogin(token).catch(() => null) : null;
  const staff = account && (account.role === 'pharmacist' || account.role === 'admin') ? account.role : undefined;
  const back = account?.role === 'patient' ? 'profile' : account?.role === 'caregiver' ? 'caregiver' : null;
  return <ShellFrame lang={lang} screen={staff ? 'console' : 'profile'} alternateHref={destinationHref('account', lang === 'en' ? 'ar' : 'en')}
    consolePage={staff && 'account'} consoleViewer={staff}>
    {account && <SessionStarted key={account.id} />}
    <header className="mb-5">
      {back && <Link href={destinationHref(back, lang)} className="inline-flex min-h-tap items-center gap-2 text-body font-semibold text-brand underline underline-offset-4">
        <ArrowLeft size={18} aria-hidden="true" className="directional-icon shrink-0" />{copy.back}
      </Link>}
      <h1 className="text-title font-bold text-brand-deep">{copy.settings}</h1>
    </header>
    {account ? <AccountSettings key={'settings-' + account.id} account={account} lang={lang}
      password={login?.password ?? true} google={await googleOffered()} /> : <section className={accountPanel + ' space-y-3'}>
      <p role="alert" className="text-body text-muted-ink">{copy.accountError}</p>
      <Link href={destinationHref('account', lang)} prefetch={false} className={buttonVariants({ className: 'text-body' })}>{copy.retry}</Link>
    </section>}
    {back && <SignOutForm lang={lang} />}
  </ShellFrame>;
}
