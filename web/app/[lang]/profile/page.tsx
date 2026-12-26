import { notFound, redirect } from 'next/navigation';
import Link from 'next/link';
import { Settings } from 'lucide-react';
import { accountCopy } from '../../../lib/accounts/copy';
import { loadMyPhone } from '../../../lib/accounts/my-phone';
import { destinationHref, signUpHref } from '../../../lib/accounts/roles';
import { requireRole } from '../../../lib/accounts/server';
import { caregiverHref } from '../../../lib/caregiver/routes';
import { Message } from '../../../lib/messages';
import { PhoneForm } from '../../../components/accounts/phone';
import { PatientProfile } from '../../../components/onboarding/profile';
import { PharmacyContact } from '../../../components/patient-plan/pharmacy-contact';
import { ShellFrame } from '../../../components/shell/frame';
import { SessionStarted } from '../../../components/shell/session-started';
import { SignOutForm } from '../../../components/shell/sign-out-form';
import { HomeTourReplay } from '../../../components/tour/launch';
import { canScan, hasScanProfile } from '../../../lib/onboarding/model';
import { loadOnboarding } from '../../../lib/onboarding/server';
import { loadPharmacy } from '../../../lib/patient-plan/pharmacy';
import { isShellLanguage, screenHref } from '../../../lib/shell/routes';
import { pageMetadata } from '../../../lib/shell/page-metadata';

export const generateMetadata = pageMetadata('/profile');

export default async function ProfilePage({ params, searchParams }: {
  params: Promise<{ lang: string }>; searchParams?: Promise<{ step?: string | string[] }>;
}) {
  const { lang } = await params;
  if (!isShellLanguage(lang)) notFound();
  const step = (await searchParams)?.step;
  if (step === 'sign-up') redirect(signUpHref(lang));
  const state = await loadOnboarding();
  if (state.kind !== 'ready') await requireRole(lang, 'profile');
  const startAtConsent = step === 'consent' && hasScanProfile(state);
  const [pharmacy, phone] = canScan(state) ? await Promise.all([loadPharmacy(), loadMyPhone()]) : [null, null];
  const alternateHref = screenHref('profile', lang === 'en' ? 'ar' : 'en')
    + (startAtConsent ? '?step=consent' : '');
  return (
    <ShellFrame lang={lang} screen="profile" alternateHref={alternateHref}>
      {state.kind === 'ready' && <SessionStarted key={state.accountId} />}
      <PatientProfile lang={lang} state={state} startAtConsent={startAtConsent} />
      {phone && <div className="mt-4"><PhoneForm phone={phone.number} lang={lang} /></div>}
      {pharmacy && <div className="mt-4"><PharmacyContact pharmacy={pharmacy} lang={lang} /></div>}
      <Link href={caregiverHref(lang)} className="mt-4 inline-flex min-h-tap items-center text-body font-semibold text-brand-deep underline">
        <Message id="caregiver.manage" lang={lang} params={{}} />
      </Link>
      {state.kind === 'ready' && <>
        <Link href={destinationHref('account', lang)} className="flex min-h-tap w-fit items-center gap-2 text-body font-semibold text-brand-deep underline">
          <Settings size={20} aria-hidden="true" className="shrink-0" />{accountCopy[lang].settings}
        </Link>
        <div className="mt-1"><HomeTourReplay id="patient" lang={lang} /></div>
        <SignOutForm lang={lang} />
      </>}
    </ShellFrame>
  );
}
