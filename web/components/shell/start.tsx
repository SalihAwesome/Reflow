import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, ClipboardCheck, HeartPulse, ScanLine, UserCheck, Users } from 'lucide-react';
import { signInHref, signUpHref } from '../../lib/accounts/roles';
import type { ShellLanguage } from '../../lib/shell/routes';
import { siteCopy } from '../../lib/shell/site-copy';
import { startCopy } from '../../lib/shell/start-copy';
import { DemoAccess } from '../accounts/demo-access';
import { FastingHelpRow } from '../daily-use/guide';
import { DoseClock } from '../patient-plan/day-view';
import { patientSlots } from '../patient-plan/slots';
import { TourLaunch } from '../tour/launch';
import { buttonVariants } from '../ui/button';

const stepIcons = [ScanLine, HeartPulse, ClipboardCheck];
// Made-up times for the labelled example. They come from no timetable and no patient.
const exampleTimes = ['2027-02-10T01:15:00Z', '2027-02-10T14:30:00Z', '2027-02-10T18:00:00Z'].map(Date.parse);

export function StartPage({ lang, demoEnabled }: { lang: ShellLanguage; demoEnabled: boolean }) {
  const copy = startCopy[lang];
  const roles = siteCopy[lang].roles;
  const [lead, month, tail] = copy.title;
  return <>
    <section aria-labelledby="start-heading"
      className="shell-gutter mx-auto grid max-w-welcome items-center gap-5 py-7 sm:gap-8 sm:py-10 lg:grid-cols-2 lg:gap-12 lg:py-14">
      <div className="max-w-patient max-lg:mx-auto">
        <h1 id="start-heading" data-tour="home-title" className="welcome-title font-bold text-ink">
          {lead}<em className="text-brand rtl:not-italic">{month}</em>{tail}
        </h1>
        <p className="mt-5 max-w-lg text-body text-muted-ink">{copy.intro}</p>
        <div data-tour="patient-access" className="mt-6 flex flex-wrap gap-x-3 gap-y-2 sm:mt-8">
          <Link href={signUpHref(lang)} prefetch={false} data-tour-detail
            className={buttonVariants({ className: 'min-h-14 flex-auto gap-3 rounded-pill px-5 text-body sm:flex-none sm:px-7' })}>
            {copy.start}<ArrowRight className="directional-icon shrink-0" size={21} aria-hidden="true" />
          </Link>
          <TourLaunch id="welcome" lang={lang} invitation />
          <div className="w-full">
            <Link href={signInHref(lang)} prefetch={false}
              className="inline-flex min-h-tap items-center rounded-control text-body font-semibold text-brand underline decoration-brand/40 underline-offset-4 hover:decoration-brand">
              {copy.signIn}
            </Link>
          </div>
        </div>
      </div>
      <Image src="/welcome-medicines.webp" width={1600} height={900} alt="" preload
        sizes="(min-width: 1216px) 564px, (min-width: 1024px) calc(50vw - 44px), (min-width: 648px) 608px, calc(100vw - 40px)"
        className="mx-auto w-full max-w-patient rounded-panel object-cover max-lg:aspect-video lg:h-full" />
    </section>
    {demoEnabled && <div className="shell-gutter mx-auto max-w-welcome pb-8 max-lg:max-w-patient lg:pb-12">
      <DemoAccess lang={lang} />
    </div>}
    <div className="border-y border-line bg-canvas">
      <div className="shell-gutter mx-auto grid max-w-welcome items-start gap-10 py-10 max-lg:max-w-patient lg:grid-cols-2 lg:gap-12 lg:py-14">
        <section aria-labelledby="how-heading">
          <h2 id="how-heading" tabIndex={-1} className="text-title font-bold text-brand-deep">{copy.how}</h2>
          <ol className="mt-6 space-y-6">
            {copy.steps.map(([title, text], index) => {
              const Icon = stepIcons[index];
              return <li key={title} data-tour={index === 0 ? 'how' : undefined} className="flex items-start gap-4">
                <span className="grid size-13 shrink-0 place-items-center rounded-pill bg-brand-soft text-brand">
                  <Icon size={23} aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <h3 className="text-body font-bold">{title}</h3>
                  <p className="text-body text-muted-ink">{text}</p>
                </div>
              </li>;
            })}
          </ol>
        </section>
        <section data-tour="example-day" aria-labelledby="example-heading">
          <div data-tour-detail className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="example-heading" className="flex-1 text-title font-bold text-brand-deep">{copy.exampleTitle}</h2>
            <span className="rounded-pill bg-fake-surface px-3 py-1 text-caption font-semibold text-fake-ink">{copy.example}</span>
          </div>
          <ul className="mt-5 divide-y divide-line rounded-panel border border-line bg-surface px-4 sm:px-5">
            {patientSlots.map(({ Icon, tone }, index) => <li key={copy.slots[index]} className="flex items-center gap-3 py-3">
              <span className={'grid size-11 shrink-0 place-items-center rounded-pill ' + tone}>
                <Icon size={23} aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1 text-body">
                <p className="font-semibold">{copy.slots[index]}</p>
                <p className="text-muted-ink">{copy.medicines[index]}</p>
              </div>
              <DoseClock time={exampleTimes[index]} lang={lang} />
            </li>)}
          </ul>
        </section>
      </div>
    </div>
    <div className="shell-gutter mx-auto max-w-welcome space-y-8 py-10 max-lg:max-w-patient lg:py-14">
      <section aria-labelledby="roles-heading">
        <h2 id="roles-heading" className="text-title font-bold text-brand-deep">{roles.title}</h2>
        <ul className="mt-6 grid gap-8 lg:grid-cols-2 lg:gap-12">
          {([['caregiver', Users], ['pharmacist', UserCheck]] as const).map(([role, Icon]) => <li key={role} className="flex items-start gap-4">
            <span className="grid size-13 shrink-0 place-items-center rounded-pill bg-brand-soft text-brand">
              <Icon size={23} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h3 className="text-body font-bold">{roles[role].title}</h3>
              <p className="text-body text-muted-ink">{roles[role].text}</p>
              <Link href={signUpHref(lang, undefined, role)} prefetch={false}
                className="inline-flex min-h-tap items-center gap-2 text-body font-semibold text-brand underline decoration-brand/40 underline-offset-4 hover:decoration-brand">
                {roles[role].action}<ArrowRight className="directional-icon shrink-0" size={19} aria-hidden="true" />
              </Link>
            </div>
          </li>)}
        </ul>
      </section>
      <FastingHelpRow lang={lang} />
    </div>
  </>;
}
