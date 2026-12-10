import Link from 'next/link';
import { ClipboardCheck, ClipboardList, Clock, RefreshCw, UserRound } from 'lucide-react';
import { Message } from '../../lib/messages';
import { screenHref, type ShellLanguage } from '../../lib/shell/routes';
import { Notice } from '../shell/notice';
import { buttonVariants } from '../ui/button';

const notices = {
  'sign-in': { Icon: UserRound, message: 'patient-plan.signin', action: 'patient-plan.profile', screen: 'profile' },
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
  return <section className="flex flex-wrap items-center gap-3 rounded-panel border border-brand bg-brand-soft p-4">
    <ClipboardCheck size={24} aria-hidden="true" className="shrink-0 text-brand-deep" />
    <p className="min-w-0 flex-1 text-body font-semibold text-brand-deep">
      <Message id="patient-plan.approved" lang={lang} params={{}} />
    </p>
    <Link href={screenHref('plan', lang) + '#new-plan-heading'} prefetch={false} className={buttonVariants({ className: 'text-body' })}>
      <Message id="patient-plan.review-new" lang={lang} params={{}} />
    </Link>
  </section>;
}

export function ReviewHoldNotice({ lang }: { lang: ShellLanguage }) {
  return <p role="status" className="flex items-start gap-3 rounded-panel bg-amber-surface p-4 text-body text-amber-ink">
    <Clock size={22} aria-hidden="true" className="mt-1 shrink-0" />
    <Message id="patient-plan.held" lang={lang} params={{}} />
  </p>;
}
