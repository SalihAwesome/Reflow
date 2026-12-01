import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { PendingAlerts } from '../../components/monitoring/actions';
import { PatientNotificationRuntime } from '../../components/patient-plan/notifications';
import { ShellRuntime } from '../../components/shell/runtime';
import { direction, isShellLanguage, languages } from '../../lib/shell/routes';
import '../globals.css';

const reflowFont = localFont({
  src: '../fonts/NotoSansArabic.woff2',
  variable: '--font-reflow',
  weight: '100 900',
  display: 'swap',
});

const displayFont = localFont({
  src: [
    { path: '../fonts/ReemKufi-500.woff2', weight: '500' },
    { path: '../fonts/ReemKufi-700.woff2', weight: '700' },
  ],
  variable: '--font-kufi',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Reflow',
  applicationName: 'Reflow',
  manifest: '/manifest.webmanifest',
  icons: { icon: '/icon-192.png', apple: '/icon-192.png' },
};

export const viewport: Viewport = {
  themeColor: '#0b5566',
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
    <html lang={lang} dir={direction(lang)} className={reflowFont.variable + ' ' + displayFont.variable}>
      <body>
        <ShellRuntime lang={lang}>
          <PatientNotificationRuntime lang={lang} />
          <PendingAlerts lang={lang} />
          {children}
        </ShellRuntime>
      </body>
    </html>
  );
}
