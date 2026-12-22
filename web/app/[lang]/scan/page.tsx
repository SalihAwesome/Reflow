import Link from 'next/link';
import { notFound } from 'next/navigation';
import demoMedicines from '../../../generated/seed/fake-abu-khalid-medicines.json';
import { ScanScreen } from '../../../components/scan/scan-screen';
import { ShellFrame } from '../../../components/shell/frame';
import { Button, buttonVariants } from '../../../components/ui/button';
import { requireRole } from '../../../lib/accounts/server';
import { loadCurrentMedicines } from '../../../lib/intake/server';
import { Message } from '../../../lib/messages';
import { onboardingCopy } from '../../../lib/onboarding/copy';
import { canScan } from '../../../lib/onboarding/model';
import { loadOnboarding } from '../../../lib/onboarding/server';
import { shellCopy } from '../../../lib/shell/copy';
import { isShellLanguage, screenHref } from '../../../lib/shell/routes';
import { pageMetadata } from '../../../lib/shell/page-metadata';

export const generateMetadata = pageMetadata('/scan');

export default async function ScanPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isShellLanguage(lang)) notFound();
  const state = await loadOnboarding();
  const current = state.kind === 'ready' && state.patient && canScan(state) ? await loadCurrentMedicines() : null;
  if (state.kind === 'ready' && state.patient && current) {
    const cachedProductIds = state.fake && demoMedicines.fake
      ? demoMedicines.medicines.map(({ productId }) => productId)
      : [];
    return (
      <ShellFrame lang={lang} screen="scan">
        <ScanScreen lang={lang} cachedProductIds={cachedProductIds} patientId={state.patient.id} fake={state.fake} current={current} />
      </ShellFrame>
    );
  }

  if (state.kind !== 'ready') await requireRole(lang, 'scan');
  const unavailable = state.kind !== 'ready' || canScan(state);
  const copy = onboardingCopy[lang];
  return (
    <ShellFrame lang={lang} screen="scan">
      <h1 className="text-title font-bold">{shellCopy[lang].screens.scan}</h1>
      <div className="mt-4 space-y-4 rounded-panel border border-line bg-surface p-4">
        <p role={unavailable ? 'alert' : undefined} className="text-body text-muted-ink">
          <Message id={unavailable ? 'onboarding.scanError' : 'onboarding.scanBlocked'} lang={lang} params={{}} />
        </p>
        {unavailable ? (
          <form action={screenHref('scan', lang)}>
            <Button type="submit" className="text-body">{copy.retry}</Button>
          </form>
        ) : (
          <Link href={screenHref('profile', lang)} className={buttonVariants({ className: 'text-body' })}>
            {copy.complete}
          </Link>
        )}
      </div>
    </ShellFrame>
  );
}
