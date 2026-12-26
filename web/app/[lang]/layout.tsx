import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { PendingAlerts } from '../../components/monitoring/actions';
import { PatientNotificationRuntime } from '../../components/patient-plan/notifications';
import { ShellRuntime } from '../../components/shell/runtime';
import { direction, isShellLanguage, languages } from '../../lib/shell/routes';
import { shellCopy } from '../../lib/shell/copy';
import { appIcons } from '../../lib/shell/icons';
import { siteCopy } from '../../lib/shell/site-copy';
import '../globals.css';

const reflowFont = localFont({
  src: '../fonts/NotoSansArabic.woff2',
  variable: '--font-reflow',
  weight: '100 900',
  display: 'swap',
});

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  if (!isShellLanguage(lang)) return {};
  const { title, description } = siteCopy[lang];
  const brand = shellCopy[lang].brand;
  return {
    title: { default: title, template: '%s | ' + brand },
    description,
    applicationName: brand,
    manifest: '/manifest.webmanifest',
    // iOS paints transparent corners black, so the Home Screen gets the icon that fills its square.
    icons: { icon: appIcons.small, apple: appIcons.maskable },
    appleWebApp: { capable: true, title: brand },
    openGraph: {
      type: 'website', siteName: brand, title, description, locale: lang === 'ar' ? 'ar_QA' : 'en_GB',
      images: [{ url: '/share-' + lang + '.jpg', width: 1200, height: 630, alt: title }],
    },
    twitter: { card: 'summary_large_image' },
  };
}

export const viewport: Viewport = {
  themeColor: '#f5f9f8',
  viewportFit: 'cover',
};

export const dynamicParams = false;

export function generateStaticParams() {
  return languages.map((lang) => ({ lang }));
}

export default async function RootLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ lang: string }>;
}) {
  const { lang } = await params;
  if (!isShellLanguage(lang)) notFound();
  return (
    <html lang={lang} dir={direction(lang)} className={reflowFont.variable}>
      <body>
        <ShellRuntime lang={lang}>
          <PatientNotificationRuntime lang={lang}>
            <PendingAlerts lang={lang} />
            {children}
          </PatientNotificationRuntime>
        </ShellRuntime>
      </body>
    </html>
  );
}
