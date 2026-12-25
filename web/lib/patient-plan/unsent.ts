import { loadScanIntake, type loadWaitingCase } from '../intake/server';
import type { PatientPlanState } from './model';

// The same condition as the Android app (changeUnsent in data/Patient.kt).
export async function changeUnsent(plan: PatientPlanState | null, waiting: Awaited<ReturnType<typeof loadWaitingCase>> | null) {
  if (!plan?.active || plan.approved || plan.reviewHold || waiting?.kind !== 'empty') return false;
  const scan = await loadScanIntake();
  return scan.kind === 'ready' && !scan.intake.submitted;
}
