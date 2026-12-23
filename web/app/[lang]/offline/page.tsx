import { notFound } from 'next/navigation';
import { OfflineScreen } from '../../../components/offline/offline-screen';
import { isShellLanguage } from '../../../lib/shell/routes';
import { pageMetadata } from '../../../lib/shell/page-metadata';

export const generateMetadata = pageMetadata('/offline');

// The service worker saves this page and shows it for any address when there is no internet. It must stay static.
export const dynamic = 'error';

export default async function OfflinePage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isShellLanguage(lang)) notFound();
  return <OfflineScreen lang={lang} />;
}
