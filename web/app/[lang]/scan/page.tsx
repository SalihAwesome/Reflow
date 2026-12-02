import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowRight, ScanLine } from 'lucide-react';
import demoMedicines from '../../../generated/seed/fake-abu-khalid-medicines.json';
import { ScanScreen } from '../../../components/scan/scan-screen';
import { ShellFrame } from '../../../components/shell/frame';
import { Button, buttonVariants } from '../../../components/ui/button';
import { Message } from '../../../lib/messages';
import { onboardingCopy } from '../../../lib/onboarding/copy';
import { canScan } from '../../../lib/onboarding/model';
import { loadOnboarding } from '../../../lib/onboarding/server';
import { shellCopy } from '../../../lib/shell/copy';
import { isShellLanguage, screenHref } from '../../../lib/shell/routes';

export default async function ScanPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isShellLanguage(lang)) notFound();
  const state = await loadOnboarding();
  if (state.kind === 'ready' && state.patient && canScan(state)) {
    const cachedProductIds = state.fake && demoMedicines.fake
      ? demoMedicines.medicines.map(({ productId }) => productId)
      : [];
    return (
      <ShellFrame lang={lang} screen="scan">
        <ScanScreen lang={lang} cachedProductIds={cachedProductIds} patientId={state.patient.id} fake={state.fake} />
      </ShellFrame>
    );
  }

  const unavailable = state.kind === 'unavailable';
  const copy = onboardingCopy[lang];
  return (
    <ShellFrame lang={lang} screen="scan">
      <h1 className="text-title font-semibold">{shellCopy[lang].screens.scan[0]}</h1>
      <div className="mt-5 space-y-4 rounded-panel border border-line bg-surface p-4 sm:p-5">
        <p role={unavailable ? 'alert' : undefined} className="flex items-start gap-3 text-body text-muted-ink">
          <ScanLine size={22} strokeWidth={1.75} aria-hidden="true" className="mt-1 shrink-0" />
          <Message id={unavailable ? 'onboarding.scanError' : 'onboarding.scanBlocked'} lang={lang} params={{}} />
        </p>
        {unavailable ? (
          <form action={screenHref('scan', lang)}>
            <Button type="submit" className="w-full text-body">{copy.retry}</Button>
          </form>
        ) : (
          <Link href={screenHref('profile', lang)} className={buttonVariants({ className: 'w-full justify-between text-body' })}>
            {copy.complete}
            <ArrowRight size={20} aria-hidden="true" className="directional-icon shrink-0" />
          </Link>
        )}
      </div>
    </ShellFrame>
  );
}
