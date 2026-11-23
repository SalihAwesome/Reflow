import Link from 'next/link';
import { Message } from '../../lib/messages';
import { screenHref, type ShellLanguage } from '../../lib/shell/routes';
import { buttonVariants } from '../ui/button';

export function PatientPlanNotice({ lang, state, localScreen }: {
  lang: ShellLanguage;
  state: 'sign-in' | 'empty' | 'unavailable' | 'loading' | 'waiting' | 'approved';
  localScreen: 'home' | 'plan';
}) {
  const message = {
    'sign-in': 'patient-plan.signin', empty: 'patient-plan.empty',
    unavailable: 'patient-plan.error', loading: 'patient-plan.loading',
    waiting: 'countdown.waiting-for-pharmacist', approved: 'patient-plan.approved',
  }[state];
  const action = state === 'loading' ? null : state === 'unavailable' ? ['patient-plan.retry', localScreen] as const
    : state === 'waiting' ? ['patient-plan.draft', 'draft'] as const
    : state === 'approved' ? ['patient-plan.review-new', 'plan'] as const
    : ['patient-plan.profile', 'profile'] as const;
  return <section className="space-y-3 rounded-panel border border-line bg-surface p-4">
    <p role={state === 'loading' ? 'status' : state === 'unavailable' ? 'alert' : undefined}
      className="text-body text-muted-ink"><Message id={message} lang={lang} params={{}} /></p>
    {action && <Link href={screenHref(action[1], lang) + (state === 'approved' ? '#new-plan-heading' : '')}
      className={buttonVariants()} prefetch={false}>
      <Message id={action[0]} lang={lang} params={{}} />
    </Link>}
  </section>;
}
