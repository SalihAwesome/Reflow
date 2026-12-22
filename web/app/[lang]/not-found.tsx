import type { Metadata } from 'next';
import { NotFoundScreen } from '../../components/shell/not-found';
import { isShellLanguage } from '../../lib/shell/routes';
import { siteCopy } from '../../lib/shell/site-copy';

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return isShellLanguage(lang) ? { title: siteCopy[lang].notFound.title } : {};
}

export default function NotFound() {
  return <NotFoundScreen />;
}
