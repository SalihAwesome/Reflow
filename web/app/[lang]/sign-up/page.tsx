import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { GoogleButton } from '../../../components/accounts/google-button';
import { SignUpForm } from '../../../components/accounts/sign-up';
import { ShellFrame } from '../../../components/shell/frame';
import { PageHeader } from '../../../components/shell/page-header';
import { accountCopy } from '../../../lib/accounts/copy';
import { googleOffered } from '../../../lib/accounts/google';
import { landingHref, parseDestination, parseSignUpRole, signInHref, signUpHref } from '../../../lib/accounts/roles';
import { readAccount } from '../../../lib/accounts/server';
import { isShellLanguage } from '../../../lib/shell/routes';
import { pageMetadata } from '../../../lib/shell/page-metadata';

export const generateMetadata = pageMetadata('/sign-up');

export default async function SignUpPage({ params, searchParams }: {
  params: Promise<{ lang: string }>; searchParams?: Promise<{ next?: string | string[]; as?: string | string[] }>;
}) {
  const { lang } = await params;
  if (!isShellLanguage(lang)) notFound();
  const query = await searchParams;
  const next = parseDestination(query?.next);
  const role = parseSignUpRole(query?.as);
  const account = await readAccount().catch(() => null);
  if (account) redirect(landingHref(account.role, next, lang));
  const copy = accountCopy[lang];
  return <ShellFrame lang={lang} screen="profile" alternateHref={signUpHref(lang === 'en' ? 'ar' : 'en', next, role)}>
    <div className="space-y-5">
      <PageHeader lang={lang} title={copy.createAccount} />
      {await googleOffered() && <GoogleButton lang={lang} next={next} />}
      <SignUpForm lang={lang} next={next} role={role} />
      <p className="flex flex-wrap items-center gap-x-2 text-body text-muted-ink">
        {copy.haveAccount}
        <Link href={signInHref(lang, next)} prefetch={false} className="inline-flex min-h-tap items-center font-semibold text-brand underline underline-offset-4">
          {copy.signIn}
        </Link>
      </p>
    </div>
  </ShellFrame>;
}
