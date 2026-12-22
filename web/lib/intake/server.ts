import 'server-only';

import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { currentMedicines } from '../console-review/model';
import { fastingWindow } from '../engine/fasting-window';
import { canScan } from '../onboarding/model';
import { loadOnboarding } from '../onboarding/server';
import { readSupabaseAccessToken, requestSupabase, requestSupabaseAsService } from '../supabase/session';
import { assessmentFor, caseDraft } from './assessment';
import { answerInput, pickedAnswers, scanInput, scanIntake, waitingCase, type RiskSummary, type WaitingCase } from './model';

export async function stageScan(input: unknown) {
  const parsed = scanInput.safeParse(input);
  if (!parsed.success) return false;
  try {
    const token = await readSupabaseAccessToken();
    if (!token) return false;
    const { patientId, selections } = parsed.data;
    const response = await requestSupabase('/rest/v1/rpc/stage_patient_scan', {
      expected_patient: patientId,
      selections: selections.map((entry) => ({ ...entry, id: randomUUID() })),
    }, token);
    return response.ok;
  } catch {
    return false;
  }
}

export async function loadHealth() {
  const [profile, scan] = await Promise.all([loadOnboarding(), loadScanIntake()]);
  if (profile.kind === 'unavailable') return { kind: 'unavailable' } as const;
  if (profile.kind !== 'ready' || !canScan(profile) || !profile.patient?.pharmacyId) {
    return { kind: 'profile' } as const;
  }
  const { patient, pharmacies, fake } = profile;
  const pharmacy = pharmacies.find(({ id }) => id === patient.pharmacyId);
  if (!pharmacy) return { kind: 'profile' } as const;
  if (scan.kind !== 'ready') return scan;
  try {
    const window = profile.window.kind === 'ready' ? fastingWindow(patient.city, profile.window.date) : null;
    return { kind: 'ready', intake: scan.intake, window, pharmacy, patient, fake } as const;
  } catch {
    return { kind: 'unavailable' } as const;
  }
}

export async function loadScanIntake() {
  try {
    const token = await readSupabaseAccessToken();
    if (!token) return { kind: 'profile' } as const;
    const response = await requestSupabase('/rest/v1/rpc/patient_scan_intake', {}, token);
    if (!response.ok) return { kind: 'unavailable' } as const;
    const intake = scanIntake.nullable().parse(await response.json());
    if (!intake) return { kind: 'scan' } as const;
    return { kind: 'ready', intake } as const;
  } catch {
    return { kind: 'unavailable' } as const;
  }
}

type AssessmentResult =
  | { kind: 'assessed'; summary: RiskSummary }
  | { kind: 'submitted'; id: string }
  | { kind: 'unavailable' | 'invalid' | 'stale' };

export async function assessHealth(input: unknown, save: boolean): Promise<AssessmentResult> {
  const parsed = answerInput.safeParse(input);
  if (!parsed.success) return { kind: 'invalid' };
  const state = await loadHealth();
  if (state.kind === 'unavailable') return state;
  if (state.kind !== 'ready' || state.intake.id !== parsed.data.intakeId) return { kind: 'stale' };
  if (!save && state.intake.submitted) return { kind: 'stale' };

  const sex = state.patient.sex ?? null;
  const { pregnancy } = parsed.data.answers;
  // The profile changed after these answers, so the patient must see the questions and the result again.
  if (sex === 'male' ? pregnancy : !pregnancy) return { kind: 'stale' };
  const picked = pickedAnswers.safeParse(sex === 'male' ? { ...parsed.data.answers, pregnancy: 'no' } : parsed.data.answers);
  if (!picked.success) return { kind: 'invalid' };
  const answers = picked.data;
  let result: ReturnType<typeof assessmentFor>;
  try {
    result = assessmentFor(answers, state.intake, state.window, state.fake);
  } catch {
    return { kind: 'invalid' };
  }
  const { risk, flags, conditions } = result;
  const fastAnyway = parsed.data.fastAnyway && flags.length === 0
    && (risk.category === 'high' || risk.category === 'incomplete');
  const summary = { category: risk.category, redFlags: [...flags], fastAnyway };
  if (!save) return { kind: 'assessed', summary };

  try {
    const draft = state.window && flags.length === 0
      ? caseDraft(state.intake, state.window, risk, state.fake, fastAnyway) : null;
    const response = await requestSupabaseAsService('/rest/v1/rpc/submit_patient_case', {
      expected_patient: state.patient.id,
      expected_pharmacy: state.pharmacy.id,
      expected_intake: state.intake.id,
      assessment: {
        ...summary, score: risk.score, reason: risk.category === 'incomplete' ? risk.reason : null,
        answers, sex, derivedAnswers: sex === 'male' ? ['pregnancy'] : [], factors: risk.factors, conditions,
        windowDate: state.window?.date ?? null,
        holdReason: flags.length > 0 ? 'red-flag' : state.window ? null : 'no-fasting-window',
      },
      draft,
    });
    if (response.status === 409) return { kind: 'stale' };
    if (!response.ok) return { kind: 'unavailable' };
    return { kind: 'submitted', id: z.uuid().parse(await response.json()) };
  } catch {
    return { kind: 'unavailable' };
  }
}

// Null means the list could not be read. An empty scan would then look like the full list, so the page stops there.
export async function loadCurrentMedicines() {
  try {
    const token = await readSupabaseAccessToken();
    if (!token) return null;
    const response = await requestSupabase('/rest/v1/rpc/patient_current_medicines', {}, token);
    return response.ok ? currentMedicines.nullable().parse(await response.json()) ?? [] : null;
  } catch {
    return null;
  }
}

export async function loadWaitingCase(): Promise<
  { kind: 'ready'; data: WaitingCase } | { kind: 'sign-in' | 'empty' | 'unavailable' }
> {
  try {
    const token = await readSupabaseAccessToken();
    if (!token) return { kind: 'sign-in' };
    const response = await requestSupabase('/rest/v1/rpc/patient_waiting_case', {}, token);
    if (response.status === 401 || response.status === 403) return { kind: 'sign-in' };
    if (!response.ok) return { kind: 'unavailable' };
    const data = waitingCase.nullable().parse(await response.json());
    return data ? { kind: 'ready', data } : { kind: 'empty' };
  } catch {
    return { kind: 'unavailable' };
  }
}
