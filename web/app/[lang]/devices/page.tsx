import { notFound } from 'next/navigation';
import { BandPatient } from '../../../components/band/patient';
import { ShellFrame } from '../../../components/shell/frame';
import { requireRole } from '../../../lib/accounts/server';
import { isShellLanguage } from '../../../lib/shell/routes';
import { pageMetadata } from '../../../lib/shell/page-metadata';

export const generateMetadata = pageMetadata('/devices');

export default async function DevicesPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isShellLanguage(lang)) notFound();
  await requireRole(lang, 'devices');
  return <ShellFrame lang={lang} screen="devices"><BandPatient lang={lang} /></ShellFrame>;
}
