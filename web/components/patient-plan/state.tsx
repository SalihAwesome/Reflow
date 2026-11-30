import Link from 'next/link';
import { Message } from '../../lib/messages';
import { screenHref, type ShellLanguage } from '../../lib/shell/routes';
import { buttonVariants } from '../ui/button';
import { PlanSkeleton } from './skeleton';

export function PatientPlanNotice({ lang, state, localScreen }: {
  lang: ShellLanguage;
  state: 'sign-in' | 'empty' | 'unavailable' | 'loading' | 'waiting' | 'approved';
  localScreen: 'home' | 'plan';
}) {
  if (state === 'loading') return <PlanSkeleton lang={lang} />;
  const message = {
    'sign-in': 'patient-plan.signin', empty: 'patient-plan.empty',
    unavailable: 'patient-plan.error',
    waiting: 'countdown.waiting-for-pharmacist', approved: 'patient-plan.approved',
  }[state];
  const action = state === 'unavailable' ? ['patient-plan.retry', localScreen] as const
    : state === 'waiting' ? ['patient-plan.draft', 'draft'] as const
    : state === 'approved' ? ['patient-plan.review-new', 'plan'] as const
    : ['patient-plan.profile', 'profile'] as const;
  return <section className="space-y-3 rounded-panel border border-line bg-surface p-4">
    <p role={state === 'unavailable' ? 'alert' : undefined}
      className="text-body text-muted-ink"><Message id={message} lang={lang} params={{}} /></p>
    <Link href={screenHref(action[1], lang) + (state === 'approved' ? '#new-plan-heading' : '')}
      className={buttonVariants({ className: 'text-body' })} prefetch={false}
      data-tour={state === 'sign-in' && localScreen === 'home' ? 'patient-access' : undefined}>
      <Message id={action[0]} lang={lang} params={{}} />
    </Link>
  </section>;
}
