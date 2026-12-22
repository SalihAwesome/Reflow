import { notFound } from 'next/navigation';
import { ResetPasswordForm } from '../../../components/accounts/password-reset';
import { ShellFrame } from '../../../components/shell/frame';
import { PageHeader } from '../../../components/shell/page-header';
import { accountCopy } from '../../../lib/accounts/copy';
import { passwordResetOrigin } from '../../../lib/accounts/server';
import { isShellLanguage, publicHref } from '../../../lib/shell/routes';
import { pageMetadata } from '../../../lib/shell/page-metadata';

export const generateMetadata = pageMetadata('/reset-password');

export default async function ResetPasswordPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isShellLanguage(lang)) notFound();
  return <ShellFrame lang={lang} screen="profile" alternateHref={publicHref('/reset-password', lang === 'en' ? 'ar' : 'en')}>
    <div className="space-y-5">
      <PageHeader lang={lang} title={accountCopy[lang].resetTitle} />
      <ResetPasswordForm lang={lang} canAskAgain={passwordResetOrigin() !== null} />
    </div>
  </ShellFrame>;
}
