import type { loadScanIntake, loadWaitingCase } from '../intake/server';
import { canScan, hasScanProfile, type OnboardingState } from '../onboarding/model';
import type { loadPatientPlan } from './server';

export const planSteps = ['profile', 'consent', 'scan', 'health', 'draft', 'plan'] as const;
export type PlanStep = typeof planSteps[number];
type Status = 'done' | 'current' | 'upcoming';

export function planProgress({ onboarding, scan, waiting, plan }: {
  onboarding: OnboardingState | null;
  scan: Awaited<ReturnType<typeof loadScanIntake>> | null;
  waiting: Awaited<ReturnType<typeof loadWaitingCase>> | null;
  plan: Awaited<ReturnType<typeof loadPatientPlan>>;
}) {
  if (plan.kind === 'ready' && plan.plan.active) return null;
  const profileReady = onboarding?.kind === 'ready' && hasScanProfile(onboarding);
  const consentReady = onboarding?.kind === 'ready' && canScan(onboarding);
  const waitingForReview = waiting?.kind === 'ready' || (plan.kind === 'ready' && !!plan.plan.reviewHold);
  const scanned = scan?.kind === 'ready' || waitingForReview;
  const submitted = waitingForReview || (scan?.kind === 'ready' && scan.intake.submitted);
  const approved = plan.kind === 'ready' && !!plan.plan.approved;
  const done = { profile: profileReady, consent: consentReady, scan: scanned, health: submitted, draft: approved, plan: false };
  const current: PlanStep | null = approved ? 'plan'
    : waitingForReview ? 'draft'
      : onboarding?.kind !== 'ready' ? null
        : !profileReady ? 'profile'
          : !consentReady ? 'consent'
            : scan?.kind === 'scan' ? 'scan'
              : scanned && !submitted ? 'health' : null;

  return {
    current,
    steps: planSteps.map((step): { id: PlanStep; status: Status } => ({
      id: step, status: done[step] ? 'done' : step === current ? 'current' : 'upcoming',
    })),
  };
}
