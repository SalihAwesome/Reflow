import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Bell, LockKeyhole, Settings, Users } from 'lucide-react';
import { DemoAccess } from '../../../components/accounts/demo-access';
import { SignInForm } from '../../../components/accounts/sign-in';
import { CreateInvitation, ReceiveInvitation, RemoveCaregiver, SharedDoses } from '../../../components/caregiver/actions';
import { MonitorOptIn, MonitorRefresh } from '../../../components/monitoring/actions';
import { Pharmacist } from '../../../components/patient-plan/day-view';
import { ShellFrame } from '../../../components/shell/frame';
import { SessionStarted } from '../../../components/shell/session-started';
import { SignOutForm, SwitchAccountForm } from '../../../components/shell/sign-out-form';
import { StatusTag } from '../../../components/shell/status-tag';
import { buttonVariants } from '../../../components/ui/button';
import { accountCopy } from '../../../lib/accounts/copy';
import { destinationHref, homeHref, signUpHref } from '../../../lib/accounts/roles';
import { demoSignInEnabled, passwordResetOrigin, readAccount } from '../../../lib/accounts/server';
import { caregiverHref } from '../../../lib/caregiver/routes';
import { sharedPatients } from '../../../lib/caregiver/shared';
import { loadCaregiver } from '../../../lib/caregiver/server';
import { Message } from '../../../lib/messages';
import { alertsHref } from '../../../lib/monitoring/routes';
import { shellCopy } from '../../../lib/shell/copy';
import { isShellLanguage, screenHref } from '../../../lib/shell/routes';
import { pageMetadata } from '../../../lib/shell/page-metadata';

export const generateMetadata = pageMetadata('/caregiver');

const panel = 'space-y-3 rounded-panel border border-line bg-surface p-5';

export default async function CaregiverPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isShellLanguage(lang)) notFound();
  const state = await loadCaregiver();
  // An invitation sits behind the # sign, where the server cannot see it. A redirect would lose it without a word.
  const staff = state.kind === 'wrong-role' ? await readAccount().catch(() => null) : null;
  const data = state.kind === 'ready' ? state.data : null;
  const patients = data?.role === 'caregiver' ? await sharedPatients(data.patients) : [];
  return <ShellFrame lang={lang} screen="profile" alternateHref={caregiverHref(lang === 'en' ? 'ar' : 'en')}>
    <div className="space-y-5">
      <header className="space-y-3">
        <h1 className="text-title font-bold"><Message id="caregiver.title" lang={lang} params={{}} /></h1>
        {data && <p className="text-body text-muted-ink">
          <Message id={data.role === 'patient' ? 'caregiver.patientHelp' : 'caregiver.caregiverHelp'} lang={lang} params={{}} />
        </p>}
      </header>
      <ReceiveInvitation lang={lang} role={data?.role ?? null} accountName={data?.name ?? null} accountId={data?.id ?? null} />
      {state.kind === 'sign-in' && <>
        <SignInForm lang={lang} next="caregiver" canReset={passwordResetOrigin() !== null} />
        <Link href={signUpHref(lang, 'caregiver', 'caregiver')} prefetch={false}
          className="inline-flex min-h-tap items-center text-body font-semibold text-brand underline underline-offset-4">
          <Message id="caregiver.signUp" lang={lang} params={{}} />
        </Link>
        {demoSignInEnabled() && <DemoAccess lang={lang} next="caregiver" roles={['caregiver']} />}
      </>}
      {staff && <section className={panel}>
        <p className="text-body text-muted-ink"><Message id="caregiver.wrongAccount" lang={lang} params={{}} /></p>
        <SwitchAccountForm lang={lang} />
        <Link href={homeHref(staff.role, lang)} className="inline-flex min-h-tap items-center text-body font-semibold text-brand-deep underline underline-offset-4">
          {shellCopy[lang].backHome}
        </Link>
      </section>}
      {(state.kind === 'unavailable' || (state.kind === 'wrong-role' && !staff)) && <section className={panel}>
        <p role="alert" className="text-body text-muted-ink"><Message id="caregiver.loadError" lang={lang} params={{}} /></p>
        <Link href={caregiverHref(lang)} className={buttonVariants()}><Message id="caregiver.refresh" lang={lang} params={{}} /></Link>
      </section>}
      {data && <><SessionStarted key={data.id} /><MonitorRefresh /></>}
      {data?.role === 'patient' && <>
        <CreateInvitation lang={lang} />
        <section className={panel}>
          <h2 className="flex items-center gap-2 text-section font-bold"><Users size={22} aria-hidden="true" /><Message id="caregiver.linked" lang={lang} params={{}} /></h2>
          <p className="text-body text-muted-ink"><Message id="caregiver.revokeHelp" lang={lang} params={{}} /></p>
          {data.links.length === 0 ? <p className="text-body text-muted-ink"><Message id="caregiver.emptyLinks" lang={lang} params={{}} /></p> : (
            <ul className="divide-y divide-line">{data.links.map((link) => <li key={link.id} className="grid gap-3 py-3 first:pt-0 last:pb-0">
              <p className="text-body font-semibold wrap-anywhere"><bdi>{link.name}</bdi></p>
              <RemoveCaregiver id={link.id} lang={lang} />
            </li>)}</ul>
          )}
        </section>
        <Link href={screenHref('plan', lang)} className="inline-flex min-h-tap items-center text-body font-semibold text-brand-deep underline">
          <Message id="caregiver.back" lang={lang} params={{}} />
        </Link>
      </>}
      {data?.role === 'caregiver' && <>
        <div className="flex flex-wrap gap-3">
          <Link href={alertsHref(lang)} className={buttonVariants({ className: 'gap-2' })}>
            <Bell size={20} aria-hidden="true" /><Message id="caregiver.alerts" lang={lang} params={{}} />
          </Link>
          <MonitorOptIn lang={lang} />
        </div>
        {patients.length === 0 && <p className={panel + ' text-body text-muted-ink'}><Message id="caregiver.emptyPatients" lang={lang} params={{}} /></p>}
        {patients.map((patient) => <section key={patient.id} className="space-y-3" aria-label={patient.name}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-section font-bold wrap-anywhere"><bdi>{patient.name}</bdi></h2>
            {patient.fake && <StatusTag lang={lang} kind="fake" />}
          </div>
          <p className="flex items-center gap-2 text-body text-muted-ink"><LockKeyhole size={20} aria-hidden="true" />
            <Message id="caregiver.readonly" lang={lang} params={{}} />
          </p>
          {patient.active && patient.active.lines.length ? <>
            <Pharmacist plan={patient.active} lang={lang} />
            {!patient.today && <p role="status" className="text-body text-muted-ink"><Message id="caregiver.noRecord" lang={lang} params={{}} /></p>}
            <SharedDoses plan={patient.active} city={patient.city} fake={patient.fake} today={patient.today} lang={lang} />
          </> : <p className={panel + ' text-body text-muted-ink'}>
            <Message id={patient.active ? 'caregiver.emptyPlan' : 'caregiver.noPlan'} lang={lang} params={{}} />
          </p>}
        </section>)}
      </>}
      {data?.role === 'caregiver' && <Link href={destinationHref('account', lang)}
        className="inline-flex min-h-tap items-center gap-2 text-body font-semibold text-brand-deep underline underline-offset-4">
        <Settings size={20} aria-hidden="true" className="shrink-0" />{accountCopy[lang].settings}
      </Link>}
      {data && <SignOutForm lang={lang} />}
    </div>
  </ShellFrame>;
}
