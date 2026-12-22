import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AccessLists } from '../../../../components/accounts/access';
import { accountPanel } from '../../../../components/accounts/form';
import { ShellFrame } from '../../../../components/shell/frame';
import { buttonVariants } from '../../../../components/ui/button';
import { loadAccess } from '../../../../lib/accounts/access';
import { accountCopy } from '../../../../lib/accounts/copy';
import { destinationHref } from '../../../../lib/accounts/roles';
import { requireRole } from '../../../../lib/accounts/server';
import { isShellLanguage } from '../../../../lib/shell/routes';
import { pageMetadata } from '../../../../lib/shell/page-metadata';

export const generateMetadata = pageMetadata('/console/access');

export default async function AccessPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isShellLanguage(lang)) notFound();
  const state = await loadAccess();
  if (state.kind !== 'ready') await requireRole(lang, 'access');
  const copy = accountCopy[lang];
  return <ShellFrame lang={lang} screen="console" alternateHref={destinationHref('access', lang === 'en' ? 'ar' : 'en')}
    consolePage="access" consoleViewer="admin">
    <header className="mb-5 space-y-1">
      <h1 className="text-title font-bold">{copy.accessTitle}</h1>
      <p className="text-ui text-muted-ink">{copy.accessIntro}</p>
    </header>
    {state.kind === 'ready' ? <AccessLists requests={state.requests} pharmacies={state.pharmacies} lang={lang} /> : <section className={accountPanel + ' space-y-3'}>
      <p role="alert" className="text-ui text-muted-ink">{copy.accessLoadError}</p>
      <Link href={destinationHref('access', lang)} prefetch={false} className={buttonVariants()}>{copy.retry}</Link>
    </section>}
  </ShellFrame>;
}
