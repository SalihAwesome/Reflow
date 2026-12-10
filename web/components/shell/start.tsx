import Link from 'next/link';
import { ArrowRight, ClipboardCheck, HeartPulse, Moon, ScanLine, Sunrise, Sunset } from 'lucide-react';
import { signInDemoPatient } from '../../lib/onboarding/actions';
import { screenHref, type ShellLanguage } from '../../lib/shell/routes';
import { startCopy } from '../../lib/shell/start-copy';
import { FastingHelpRow } from '../daily-use/guide';
import { DemoAccess } from '../demo-clock/demo-access';
import { DoseClock } from '../patient-plan/day-view';
import { buttonVariants } from '../ui/button';

const stepIcons = [ScanLine, HeartPulse, ClipboardCheck];
const slotIcons = [Sunrise, Sunset, Moon];
// Made-up times for the labelled example. They come from no timetable and no patient.
const exampleTimes = ['2027-02-10T01:15:00Z', '2027-02-10T14:30:00Z', '2027-02-10T18:00:00Z'].map(Date.parse);

export function StartPage({ lang, demoEnabled }: { lang: ShellLanguage; demoEnabled: boolean }) {
  const copy = startCopy[lang];
  const profile = screenHref('profile', lang);
  return <div className="space-y-6">
    <section className="space-y-5 rounded-panel bg-brand-deep p-5 text-paper shadow-panel sm:p-7" aria-labelledby="start-heading">
      <div className="space-y-3">
        <h1 id="start-heading" data-tour="home-title" className="text-title font-bold text-balance">{copy.title}</h1>
        <p className="text-body text-brand-on-dark">{copy.intro}</p>
      </div>
      <div className="space-y-1">
        <Link href={profile + '?step=sign-up'} prefetch={false} data-tour="patient-access"
          className={buttonVariants({ variant: 'inverse', className: 'w-full justify-between text-body' })}>
          {copy.start}<ArrowRight className="directional-icon shrink-0" size={20} aria-hidden="true" />
        </Link>
        <Link href={profile} prefetch={false}
          className="press-feedback flex min-h-tap items-center justify-center rounded-control text-body font-semibold text-paper underline underline-offset-4 focus-visible:outline-paper">
          {copy.signIn}
        </Link>
      </div>
    </section>
    {demoEnabled && <DemoAccess lang={lang} signInAction={signInDemoPatient.bind(null, lang)} />}
    <section className="space-y-3" aria-labelledby="how-heading">
      <h2 id="how-heading" className="text-section font-bold">{copy.how}</h2>
      <ol className="divide-y divide-line rounded-panel border border-line bg-surface">
        {copy.steps.map(([title, text], index) => {
          const Icon = stepIcons[index];
          return <li key={title} className="flex items-start gap-3 p-4">
            <span className="grid size-11 shrink-0 place-items-center rounded-control bg-brand-soft text-brand-deep">
              <Icon size={23} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h3 className="text-body font-semibold">{title}</h3>
              <p className="text-body text-muted-ink">{text}</p>
            </div>
          </li>;
        })}
      </ol>
    </section>
    <section className="space-y-3" aria-labelledby="example-heading">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="example-heading" className="text-section font-bold">{copy.exampleTitle}</h2>
        <span className="rounded-pill bg-fake-surface px-3 py-1 text-caption font-semibold text-fake-ink">{copy.example}</span>
      </div>
      <ul className="divide-y divide-line overflow-hidden rounded-panel border border-line bg-surface">
        {slotIcons.map((Icon, index) => <li key={index} className="flex items-center gap-3 px-4 py-3">
          <Icon size={22} aria-hidden="true" className="shrink-0 text-brand" />
          <div className="min-w-0 flex-1 text-body">
            <p className="font-semibold">{copy.slots[index]}</p>
            <p className="text-muted-ink">{copy.medicines[index]}</p>
          </div>
          <DoseClock time={exampleTimes[index]} lang={lang} />
        </li>)}
      </ul>
    </section>
    <FastingHelpRow lang={lang} />
  </div>;
}
