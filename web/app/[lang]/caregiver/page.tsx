import Link from 'next/link';
import { notFound } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { ArrowLeft, Bell, ChevronDown, LockKeyhole, UserRound, Users } from 'lucide-react';
import { CreateInvitation, ReceiveInvitation, RemoveCaregiver, SharedDoses } from '../../../components/caregiver/actions';
import { DemoSignIn } from '../../../components/demo-clock/sign-in';
import { MonitorOptIn, MonitorRefresh } from '../../../components/monitoring/actions';
import { Pharmacist } from '../../../components/patient-plan/day-view';
import { ShellFrame } from '../../../components/shell/frame';
import { SessionStarted } from '../../../components/shell/session-started';
import { StatusTag } from '../../../components/shell/status-tag';
import { buttonVariants } from '../../../components/ui/button';
import { caregiverHref } from '../../../lib/caregiver/routes';
import { loadCaregiver } from '../../../lib/caregiver/server';
import { demoSignInEnabled, signInWithDemoAccount } from '../../../lib/clock/demo-account';
import { signInToDemo } from '../../../lib/clock/server';
import { Message } from '../../../lib/messages';
import { alertsHref } from '../../../lib/monitoring/routes';
import { isShellLanguage, screenHref } from '../../../lib/shell/routes';

const panel = 'space-y-4 rounded-panel border border-line bg-surface p-5';
const empty = 'rounded-panel border border-line bg-surface px-4 py-3 text-body text-muted-ink';

export default async function CaregiverPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isShellLanguage(lang)) notFound();
  const language = lang;
  const state = await loadCaregiver();
  const data = state.kind === 'ready' ? state.data : null;
  async function signIn(demo: boolean, _state: string | null, form: FormData) {
    'use server';
    try {
      const role = demo ? await signInWithDemoAccount('caregiver') : await signInToDemo(form);
      if (!role) return 'demoClock.signInError' as const;
      revalidatePath(caregiverHref(language));
      return null;
    } catch {
      return 'demoClock.unavailable' as const;
    }
  }
  const signInAction = signIn.bind(null, false);
  const demoAction = demoSignInEnabled() ? signIn.bind(null, true) : undefined;
  return <ShellFrame lang={lang} screen="profile" consoleSubpage={{ alternateHref: caregiverHref(lang === 'en' ? 'ar' : 'en') }}>
    <div className="space-y-8">
      <header className="space-y-2">
        <h1 className="text-title font-semibold"><Message id="caregiver.title" lang={lang} params={{}} /></h1>
        {data && <p className="text-body text-muted-ink">
          <Message id={data.role === 'patient' ? 'caregiver.patientHelp' : 'caregiver.caregiverHelp'} lang={lang} params={{}} />
        </p>}
      </header>
      <ReceiveInvitation lang={lang} role={data?.role ?? null} accountName={data?.name ?? null} accountId={data?.id ?? null} />
      {state.kind === 'sign-in' && <section className="space-y-3">
        <h2 className="text-section font-semibold"><Message id="caregiver.signIn" lang={lang} params={{}} /></h2>
        <DemoSignIn lang={lang} signIn={signInAction} demoAction={demoAction} />
      </section>}
      {(state.kind === 'wrong-role' || state.kind === 'unavailable') && <section className={panel}>
        <p role="alert" className="text-body text-muted-ink">
          <Message id={state.kind === 'wrong-role' ? 'caregiver.wrongRole' : 'caregiver.loadError'} lang={lang} params={{}} />
        </p>
        <Link href={caregiverHref(lang)} className={buttonVariants()}><Message id="caregiver.refresh" lang={lang} params={{}} /></Link>
        {state.kind === 'wrong-role' && <DemoSignIn lang={lang} signIn={signInAction} demoAction={demoAction} />}
      </section>}
      {data && <><SessionStarted key={data.id} /><MonitorRefresh /></>}
      {data && <details className="group">
        <summary className="flex w-fit min-h-tap cursor-pointer list-none items-center gap-2 rounded-control py-3 text-body font-semibold text-brand [&::-webkit-details-marker]:hidden">
          <Message id="caregiver.switchAccount" lang={lang} params={{}} />
          <ChevronDown size={20} aria-hidden="true" className="transition-transform group-open:rotate-180 motion-reduce:transition-none" />
        </summary>
        <DemoSignIn lang={lang} signIn={signInAction} demoAction={demoAction} />
      </details>}
      {data?.role === 'patient' && <>
        <CreateInvitation lang={lang} />
        <section className="space-y-3">
          <div className="space-y-1">
            <h2 className="flex items-center gap-2 text-section font-semibold">
              <Users size={22} aria-hidden="true" className="text-muted-ink" /><Message id="caregiver.linked" lang={lang} params={{}} />
            </h2>
            <p className="text-body text-muted-ink"><Message id="caregiver.revokeHelp" lang={lang} params={{}} /></p>
          </div>
          {data.links.length === 0 ? <p className={empty}><Message id="caregiver.emptyLinks" lang={lang} params={{}} /></p> : (
            <ul className="divide-y divide-line overflow-hidden rounded-panel border border-line bg-surface">{data.links.map((link) =>
              <li key={link.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-3">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-control bg-brand-soft text-brand">
                    <UserRound size={20} strokeWidth={1.75} aria-hidden="true" />
                  </span>
                  <p className="min-w-0 text-body font-semibold wrap-anywhere"><bdi>{link.name}</bdi></p>
                </div>
                <RemoveCaregiver id={link.id} lang={lang} />
              </li>)}</ul>
          )}
        </section>
        <Link href={screenHref('plan', lang)} className="inline-flex min-h-tap items-center gap-2 text-body font-semibold text-brand underline">
          <ArrowLeft size={20} aria-hidden="true" className="directional-icon shrink-0" />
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
        {data.patients.length === 0 && <p className={empty}><Message id="caregiver.emptyPatients" lang={lang} params={{}} /></p>}
        {data.patients.map((patient) => <section key={patient.id} className="space-y-3" aria-label={patient.name}>
          <div className="space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-section font-semibold wrap-anywhere"><bdi>{patient.name}</bdi></h2>
              {patient.fake && <StatusTag lang={lang} kind="fake" />}
            </div>
            <p className="flex items-center gap-2 text-ui text-muted-ink"><LockKeyhole size={18} aria-hidden="true" className="shrink-0" />
              <Message id="caregiver.readonly" lang={lang} params={{}} />
            </p>
          </div>
          {patient.active && patient.active.lines.length ? <>
            <Pharmacist plan={patient.active} lang={lang} />
            <SharedDoses plan={patient.active} city={patient.city} fake={patient.fake} lang={lang} />
          </> : <p className={empty}>
            <Message id={patient.active ? 'caregiver.emptyPlan' : 'caregiver.noPlan'} lang={lang} params={{}} />
          </p>}
        </section>)}
      </>}
    </div>
  </ShellFrame>;
}
