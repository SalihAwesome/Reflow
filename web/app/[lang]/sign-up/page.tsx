import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { SignUpForm } from '../../../components/accounts/sign-up';
import { ShellFrame } from '../../../components/shell/frame';
import { PageHeader } from '../../../components/shell/page-header';
import { accountCopy } from '../../../lib/accounts/copy';
import { landingHref, parseDestination, signInHref, signUpHref } from '../../../lib/accounts/roles';
import { readAccount } from '../../../lib/accounts/server';
import { isShellLanguage } from '../../../lib/shell/routes';

export default async function SignUpPage({ params, searchParams }: {
  params: Promise<{ lang: string }>; searchParams?: Promise<{ next?: string | string[] }>;
}) {
  const { lang } = await params;
  if (!isShellLanguage(lang)) notFound();
  const next = parseDestination((await searchParams)?.next);
  const account = await readAccount().catch(() => null);
  if (account) redirect(landingHref(account.role, next, lang));
  const copy = accountCopy[lang];
  return <ShellFrame lang={lang} screen="profile" alternateHref={signUpHref(lang === 'en' ? 'ar' : 'en', next)}>
    <div className="space-y-5">
      <PageHeader lang={lang} title={copy.createAccount} />
      <SignUpForm lang={lang} />
      <p className="flex flex-wrap items-center gap-x-2 text-body text-muted-ink">
        {copy.haveAccount}
        <Link href={signInHref(lang, next)} prefetch={false} className="inline-flex min-h-tap items-center font-semibold text-brand underline underline-offset-4">
          {copy.signIn}
        </Link>
      </p>
    </div>
  </ShellFrame>;
}
