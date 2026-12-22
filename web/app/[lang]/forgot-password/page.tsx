import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ForgotPasswordForm } from '../../../components/accounts/password-reset';
import { ShellFrame } from '../../../components/shell/frame';
import { PageHeader } from '../../../components/shell/page-header';
import { accountCopy } from '../../../lib/accounts/copy';
import { signInHref } from '../../../lib/accounts/roles';
import { passwordResetOrigin } from '../../../lib/accounts/server';
import { isShellLanguage, publicHref } from '../../../lib/shell/routes';
import { pageMetadata } from '../../../lib/shell/page-metadata';

export const generateMetadata = pageMetadata('/forgot-password');

export default async function ForgotPasswordPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isShellLanguage(lang)) notFound();
  if (!passwordResetOrigin()) redirect(signInHref(lang));
  const copy = accountCopy[lang];
  return <ShellFrame lang={lang} screen="profile" alternateHref={publicHref('/forgot-password', lang === 'en' ? 'ar' : 'en')}>
    <div className="space-y-5">
      <PageHeader lang={lang} title={copy.forgotPassword} intro={copy.forgotIntro} />
      <ForgotPasswordForm lang={lang} />
      <Link href={signInHref(lang)} prefetch={false} className="inline-flex min-h-tap items-center text-body font-semibold text-brand underline underline-offset-4">
        {copy.backToSignIn}
      </Link>
    </div>
  </ShellFrame>;
}
