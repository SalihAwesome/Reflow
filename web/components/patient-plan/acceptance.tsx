'use client';

import { Check, CircleAlert, CircleCheck } from 'lucide-react';
import { useActionState } from 'react';
import { toast } from 'sonner';
import { acceptPatientPlan, type Acceptance } from '../../lib/patient-plan/actions';
import type { PatientPlan } from '../../lib/patient-plan/model';
import { Message, renderTemplate } from '../../lib/messages';
import type { ShellLanguage } from '../../lib/shell/routes';
import { Button } from '../ui/button';
import { ApprovedPreview, Pharmacist } from './day-view';

export function PlanAcceptance({ plan, active, lang }: { plan: PatientPlan; active: boolean; lang: ShellLanguage }) {
  const [state, action, pending] = useActionState<Acceptance, FormData>(async (previous, data) => {
    const result = await acceptPatientPlan(previous, data);
    if (result === 'accepted') toast.success(renderTemplate('patient-plan.accepted', {}, lang));
    return result;
  }, 'idle');
  return (
    <section className="space-y-4" aria-labelledby="new-plan-heading">
      <div className="space-y-2">
        <h2 id="new-plan-heading" className="scroll-mt-4 text-section font-semibold">
          <Message id={plan.scheduleKind === "normal" ? "ramadan.normal-approved" : "patient-plan.approved"} lang={lang} params={{}} />
        </h2>
        <Pharmacist plan={plan} lang={lang} />
        <p className="text-body text-muted-ink">
          <Message id={active ? 'patient-plan.reviewUpdate' : 'patient-plan.review'} lang={lang} params={{}} />
        </p>
      </div>
      <ApprovedPreview plan={plan} lang={lang} />
      <form action={action} className="space-y-3 pt-1">
        <input type="hidden" name="version" value={plan.id} />
        <Button type="submit" disabled={pending || state === 'accepted'} className="w-full gap-2 text-body">
          <CircleCheck size={20} aria-hidden="true" />
          <Message id={pending ? 'patient-plan.accepting' : 'patient-plan.accept'} lang={lang} params={{}} />
        </Button>
        {state === 'accepted' && <p role="status" className="flex items-start gap-2 text-body text-green-ink">
          <Check size={20} aria-hidden="true" className="mt-1 shrink-0" />
          <Message id="patient-plan.accepted" lang={lang} params={{}} />
        </p>}
        {(state === 'unavailable' || state === 'stale') && <p role="alert" className="flex items-start gap-2 text-body text-red-ink">
          <CircleAlert size={20} aria-hidden="true" className="mt-1 shrink-0" />
          <Message id={state === 'stale' ? 'patient-plan.stale' : 'patient-plan.acceptError'} lang={lang} params={{}} />
        </p>}
      </form>
    </section>
  );
}
