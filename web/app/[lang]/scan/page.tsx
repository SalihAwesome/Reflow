import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ShellFrame } from '../../../components/shell/frame';
import { screenPage } from '../../../components/shell/screen-page';
import { buttonVariants } from '../../../components/ui/button';
import { Message } from '../../../lib/messages';
import { onboardingCopy } from '../../../lib/onboarding/copy';
import { canScan } from '../../../lib/onboarding/model';
import { loadOnboarding } from '../../../lib/onboarding/server';
import { shellCopy } from '../../../lib/shell/copy';
import { isShellLanguage, screenHref } from '../../../lib/shell/routes';

const ScanPlaceholder = screenPage('scan');

export default async function ScanPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isShellLanguage(lang)) notFound();
  const state = await loadOnboarding();
  if (canScan(state)) return ScanPlaceholder({ params });

  const unavailable = state.kind === 'unavailable';
  const copy = onboardingCopy[lang];
  return (
    <ShellFrame lang={lang} screen="scan">
      <h1 className="text-title font-bold">{shellCopy[lang].screens.scan[0]}</h1>
      <div className="mt-4 space-y-4 rounded-panel border border-line bg-surface p-4">
        <p role={unavailable ? 'alert' : undefined} className="text-body text-muted-ink">
          <Message id={unavailable ? 'onboarding.scanError' : 'onboarding.scanBlocked'} lang={lang} params={{}} />
        </p>
        <Link href={screenHref('profile', lang)} className={buttonVariants({ className: 'text-body' })}>
          {copy.complete}
        </Link>
      </div>
    </ShellFrame>
  );
}
