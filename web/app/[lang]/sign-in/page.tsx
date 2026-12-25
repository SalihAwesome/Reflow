import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { DemoAccess } from '../../../components/accounts/demo-access';
import { FormMessage } from '../../../components/accounts/form';
import { GoogleButton } from '../../../components/accounts/google-button';
import { SignInForm } from '../../../components/accounts/sign-in';
import { ShellFrame } from '../../../components/shell/frame';
import { PageHeader } from '../../../components/shell/page-header';
import { AccountDeleted } from '../../../components/shell/sign-out-form';
import { accountCopy } from '../../../lib/accounts/copy';
import { googleOffered } from '../../../lib/accounts/google';
import { landingHref, parseDestination, signInHref, signInNotices, signUpHref } from '../../../lib/accounts/roles';
import { demoSignInEnabled, passwordResetOrigin, readAccount } from '../../../lib/accounts/server';
import { isShellLanguage } from '../../../lib/shell/routes';
import { pageMetadata } from '../../../lib/shell/page-metadata';

export const generateMetadata = pageMetadata('/sign-in');

export default async function SignInPage({ params, searchParams }: {
  params: Promise<{ lang: string }>; searchParams?: Promise<{ next?: string | string[]; notice?: string | string[] }>;
}) {
  const { lang } = await params;
  if (!isShellLanguage(lang)) notFound();
  const query = await searchParams;
  const next = parseDestination(query?.next);
  const notice = signInNotices.find((known) => known === query?.notice);
  const account = await readAccount().catch(() => null);
  if (account) redirect(landingHref(account.role, next, lang));
  const copy = accountCopy[lang];
  return <ShellFrame lang={lang} screen="profile" alternateHref={signInHref(lang === 'en' ? 'ar' : 'en', next)}>
    <div className="space-y-5">
      <PageHeader lang={lang} title={copy.signInTitle} intro={copy.signInIntro} />
      {notice && <FormMessage tone="done">{copy.notices[notice]}</FormMessage>}
      {notice === 'account-deleted' && <AccountDeleted />}
      <SignInForm lang={lang} next={next} canReset={passwordResetOrigin() !== null} />
      {await googleOffered() && <GoogleButton lang={lang} next={next} />}
      <p className="flex flex-wrap items-center gap-x-2 text-body text-muted-ink">
        {copy.newHere}
        <Link href={signUpHref(lang, next)} prefetch={false} className="inline-flex min-h-tap items-center font-semibold text-brand underline underline-offset-4">
          {copy.createAccount}
        </Link>
      </p>
      {demoSignInEnabled() && <DemoAccess lang={lang} next={next} />}
    </div>
  </ShellFrame>;
}
