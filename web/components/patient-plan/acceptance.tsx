'use client';

import { CirclePlus, CircleX, Clock } from 'lucide-react';
import { useActionState } from 'react';
import { toast } from 'sonner';
import { acceptPatientPlan, type Acceptance } from '../../lib/patient-plan/actions';
import { planChanges } from '../../lib/patient-plan/changes';
import type { PatientPlan } from '../../lib/patient-plan/model';
import { Message, renderTemplate } from '../../lib/messages';
import type { ShellLanguage } from '../../lib/shell/routes';
import { cn } from '../../lib/utils';
import { Button } from '../ui/button';
import { ApprovedPreview, Pharmacist } from './day-view';

const acceptErrors = {
  stale: 'patient-plan.stale', held: 'patient-plan.held', unavailable: 'patient-plan.acceptError',
};

const changeMarks = {
  'removed': { Icon: CircleX, tone: 'bg-amber-surface text-amber-ink' },
  added: { Icon: CirclePlus, tone: 'bg-brand-soft text-brand-deep' },
  moved: { Icon: Clock, tone: 'bg-canvas text-ink' },
};

function PlanChanges({ active, plan, lang }: { active: PatientPlan; plan: PatientPlan; lang: ShellLanguage }) {
  const changes = planChanges(active, plan);
  return <div className="space-y-2">
    <h3 className="text-body font-bold"><Message id="patient-plan.changes" lang={lang} params={{}} /></h3>
    {changes.length === 0 ? <p className="text-body text-muted-ink"><Message id="patient-plan.change-none" lang={lang} params={{}} /></p>
      : <ul className="space-y-2">
        {changes.map(({ kind, name }) => {
          const { Icon, tone } = changeMarks[kind];
          return <li key={kind + name} className={cn('flex items-start gap-3 rounded-control p-3 text-body', tone)}>
            <Icon size={21} aria-hidden="true" className="mt-1 shrink-0" />
            <span className="min-w-0 wrap-anywhere">
              <span className="block font-semibold"><bdi>{name}</bdi></span>
              <Message id={'patient-plan.change-' + kind} lang={lang} params={{}} />
            </span>
          </li>;
        })}
      </ul>}
  </div>;
}

export function PlanAcceptance({ plan, active, lang }: { plan: PatientPlan; active: PatientPlan | null; lang: ShellLanguage }) {
  const [state, action, pending] = useActionState<Acceptance, FormData>(async (previous, data) => {
    const result = await acceptPatientPlan(previous, data);
    if (result === 'accepted') toast.success(renderTemplate('patient-plan.accepted', {}, lang));
    return result;
  }, 'idle');
  return (
    <section className="space-y-4 rounded-panel border border-line bg-surface p-4" aria-labelledby="new-plan-heading">
      <div className="space-y-1">
        <h2 id="new-plan-heading" className="scroll-mt-4 text-section font-bold">
          <Message id={plan.scheduleKind === "normal" ? "ramadan.normal-approved" : "patient-plan.approved"} lang={lang} params={{}} />
        </h2>
        <Pharmacist plan={plan} lang={lang} />
        <p className="text-body text-muted-ink">
          <Message id={active ? 'patient-plan.reviewUpdate' : 'patient-plan.review'} lang={lang} params={{}} />
        </p>
      </div>
      {active && <PlanChanges active={active} plan={plan} lang={lang} />}
      <ApprovedPreview plan={plan} lang={lang} />
      <form action={action} className="space-y-2">
        <input type="hidden" name="version" value={plan.id} />
        <Button type="submit" disabled={pending || state === 'accepted'} className="w-full">
          <Message id={pending ? 'patient-plan.accepting' : 'patient-plan.accept'} lang={lang} params={{}} />
        </Button>
        {state === 'accepted' && <p role="status" className="text-body">
          <Message id="patient-plan.accepted" lang={lang} params={{}} />
        </p>}
        {(state === 'unavailable' || state === 'stale' || state === 'held') && <p role="alert" className="text-body text-red-ink">
          <Message id={acceptErrors[state]} lang={lang} params={{}} />
        </p>}
      </form>
    </section>
  );
}
