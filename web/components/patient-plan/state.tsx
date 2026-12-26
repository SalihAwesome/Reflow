import Link from 'next/link';
import { ClipboardCheck, ClipboardList, Clock, Pill, RefreshCw, TriangleAlert } from 'lucide-react';
import { Message } from '../../lib/messages';
import { screenHref, type ShellLanguage } from '../../lib/shell/routes';
import { Notice } from '../shell/notice';
import { buttonVariants } from '../ui/button';
import { changeCopy, trackerCopy } from './copy';

const notices = {
  empty: { Icon: ClipboardList, message: 'patient-plan.empty', action: 'patient-plan.home', screen: 'home' },
  unavailable: { Icon: RefreshCw, message: 'patient-plan.error', action: 'patient-plan.retry', screen: null },
  waiting: { Icon: Clock, message: 'countdown.waiting-for-pharmacist', action: 'patient-plan.draft', screen: 'draft' },
} as const;

export function PatientPlanNotice({ lang, state, localScreen }: {
  lang: ShellLanguage; state: keyof typeof notices; localScreen: 'home' | 'plan';
}) {
  const { Icon, message, action, screen } = notices[state];
  return <Notice Icon={Icon} alert={state === 'unavailable'} action={
    <Link href={screenHref(screen ?? localScreen, lang)} className={buttonVariants({ className: 'text-body' })} prefetch={false}>
      <Message id={action} lang={lang} params={{}} />
    </Link>
  }><Message id={message} lang={lang} params={{}} /></Notice>;
}

export function NewPlanNotice({ lang }: { lang: ShellLanguage }) {
  return <section className="space-y-3 rounded-panel border border-brand bg-brand-soft p-4">
    <p className="flex items-center gap-3 text-body font-semibold text-brand-deep">
      <ClipboardCheck size={24} aria-hidden="true" className="shrink-0" />
      <Message id="patient-plan.approved" lang={lang} params={{}} />
    </p>
    <Link href={screenHref('plan', lang) + '#new-plan-heading'} prefetch={false}
      className={buttonVariants({ className: 'w-full text-body' })}>
      <Message id="patient-plan.review-new" lang={lang} params={{}} />
    </Link>
  </section>;
}

export function ChangeMedicines({ lang }: { lang: ShellLanguage }) {
  return <section className="space-y-3 rounded-panel border border-line bg-surface p-4">
    <p className="text-body text-muted-ink"><Message id="patient-plan.change-help" lang={lang} params={{}} /></p>
    <Link href={screenHref('scan', lang)} prefetch={false}
      className={buttonVariants({ variant: 'inverse', className: 'w-full border border-line text-body' })}>
      <Pill size={20} aria-hidden="true" className="shrink-0" />
      <Message id="patient-plan.change-medicines" lang={lang} params={{}} />
    </Link>
  </section>;
}

export function ChangeNotice({ lang }: { lang: ShellLanguage }) {
  return <section className="space-y-2 rounded-panel bg-amber-surface p-4 text-amber-ink">
    <p role="status" className="flex items-start gap-3 text-body">
      <Clock size={22} aria-hidden="true" className="mt-1 shrink-0" />
      <Message id="patient-plan.change-waiting" lang={lang} params={{}} />
    </p>
    <Link href={screenHref('draft', lang)} prefetch={false} className="inline-flex min-h-tap items-center text-body font-semibold underline underline-offset-4">
      <Message id="patient-plan.draft" lang={lang} params={{}} />
    </Link>
  </section>;
}

// The patient changed the medicines of an active plan and has not answered the health questions, which send the list.
export function UnsentChangeNotice({ lang }: { lang: ShellLanguage }) {
  return <section className="space-y-2 rounded-panel bg-amber-surface p-4 text-amber-ink">
    <p role="status" className="flex items-start gap-3 text-body">
      <TriangleAlert size={22} aria-hidden="true" className="mt-1 shrink-0" />{changeCopy[lang].unsent}
    </p>
    <Link href={screenHref('health', lang)} prefetch={false} className="inline-flex min-h-tap items-center text-body font-semibold underline underline-offset-4">
      {trackerCopy[lang].steps.health[1]}
    </Link>
  </section>;
}

export function ReviewHoldNotice({ lang }: { lang: ShellLanguage }) {
  return <p role="status" className="flex items-start gap-3 rounded-panel bg-amber-surface p-4 text-body text-amber-ink">
    <Clock size={22} aria-hidden="true" className="mt-1 shrink-0" />
    <Message id="patient-plan.held" lang={lang} params={{}} />
  </p>;
}
