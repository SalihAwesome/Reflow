'use client';

import { useActionState } from 'react';
import { toast } from 'sonner';
import { acceptPatientPlan, type Acceptance } from '../../lib/patient-plan/actions';
import type { PatientPlan } from '../../lib/patient-plan/model';
import { Message, renderTemplate } from '../../lib/messages';
import type { ShellLanguage } from '../../lib/shell/routes';
import { Button } from '../ui/button';
import { ApprovedPreview, Pharmacist } from './day-view';

const acceptErrors = {
  stale: 'patient-plan.stale', held: 'patient-plan.held', unavailable: 'patient-plan.acceptError',
};

export function PlanAcceptance({ plan, active, lang }: { plan: PatientPlan; active: boolean; lang: ShellLanguage }) {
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
