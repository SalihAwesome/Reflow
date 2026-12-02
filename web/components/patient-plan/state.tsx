import Link from 'next/link';
import { ArrowRight, CircleAlert, ClipboardList, Clock, FileCheck2, UserRound } from 'lucide-react';
import { Message } from '../../lib/messages';
import { screenHref, type ShellLanguage } from '../../lib/shell/routes';
import { cn } from '../../lib/utils';
import { buttonVariants } from '../ui/button';
import { PlanSkeleton } from './skeleton';

const icons = { 'sign-in': UserRound, empty: ClipboardList, unavailable: CircleAlert, waiting: Clock, approved: FileCheck2 };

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
  const Icon = icons[state];
  return <section className="space-y-4 rounded-panel border border-line bg-surface p-4 sm:p-5">
    <p role={state === 'unavailable' ? 'alert' : undefined}
      className={cn('flex items-start gap-3 text-body', state === 'unavailable' ? 'text-red-ink' : 'text-muted-ink')}>
      <Icon size={22} strokeWidth={1.75} aria-hidden="true" className="mt-1 shrink-0" />
      <Message id={message} lang={lang} params={{}} />
    </p>
    <Link href={screenHref(action[1], lang) + (state === 'approved' ? '#new-plan-heading' : '')}
      className={buttonVariants({ className: 'w-full justify-between text-body' })} prefetch={false}
      data-tour={state === 'sign-in' && localScreen === 'home' ? 'patient-access' : undefined}>
      <Message id={action[0]} lang={lang} params={{}} />
      <ArrowRight size={20} aria-hidden="true" className="directional-icon shrink-0" />
    </Link>
  </section>;
}
