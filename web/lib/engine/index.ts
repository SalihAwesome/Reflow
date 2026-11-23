import { z } from 'zod';
import windowSeed from '../../generated/seed/fake-window.json';
import { missingSchema, utcTimeSchema, type Missing, type UtcTime } from '../contracts';
import type { Medicine, Patient } from '../contracts/model';
import { draftPlan, type DraftContext, type DraftPlan } from './plan';
import { redFlags, redFlagsAnswered, type RedFlagId } from './red-flags';

export type FastingWindow = {
  city: string;
  date: string;
  fajr: UtcTime;
  maghrib: UtcTime;
  nextFajr: UtcTime;
  fastingMinutes: number;
  doseWindow: { start: UtcTime; end: UtcTime };
  source: string;
} & (
  | { fake: true; status: 'default'; provenance: 'fixture'; demoDate: Missing }
  | { fake: false; status: 'verified' | 'unverified'; provenance: 'timetable' | 'patient-entered' }
);

export type FastingWindowService = (city: string, date: string) => FastingWindow;
export type DraftPlanService = (
  patient: Patient,
  medicines: readonly Medicine[],
  window: FastingWindow,
  context: DraftContext,
) => DraftPlan;

const fixtureWindow = z.strictObject({
  city: z.string().min(1),
  date: z.iso.date(),
  fajr: utcTimeSchema,
  maghrib: utcTimeSchema,
  nextFajr: utcTimeSchema,
  fastingMinutes: z.int().positive(),
  doseWindow: z.strictObject({ start: utcTimeSchema, end: utcTimeSchema }),
  source: z.string().min(1),
  fake: z.literal(true),
  status: z.literal('default'),
  demoDate: missingSchema,
});

// U07 replaced the fasting-window stub. The seed fixture stays for tests and
// the demo clock, which read it until the team names the demo date.
export { fastingWindow, patientFastingWindow } from './fasting-window';
export const fixtureFastingWindow = (): FastingWindow => ({ ...fixtureWindow.parse(windowSeed), provenance: 'fixture' });
// U15 replaced the draft stub with the plan engine and the whole-plan check.
export { draftPlan, planTemplateIds, type DraftContext, type DraftPlan } from './plan';
export { checkPlan, slotTimes, type PlanCheck, type PlanCheckContext, type PlanIssue } from './plan-check';
export { riskScore, type RiskScore } from './risk';
// draftPlan keeps the U02 interface.
export type DraftPlanMatchesService = typeof draftPlan extends DraftPlanService ? true : never;

export type CaseStart =
  | { kind: 'review-case'; reason: 'red-flag'; redFlags: readonly [RedFlagId, ...RedFlagId[]]; draft: null }
  | { kind: 'review-case'; reason: 'red-flags-unanswered'; redFlags: readonly []; draft: null }
  | { kind: 'draft'; redFlags: readonly []; draft: DraftPlan };

// A red flag opens a review case with no draft. So does an unanswered red-flag
// question, because a missing answer is not "none". The pharmacist starts the
// draft from the console. Every other case gets a draft from draftPlan.
export function openCase(
  patient: Patient,
  medicines: readonly Medicine[],
  window: FastingWindow,
  context: DraftContext,
): CaseStart {
  const [first, ...rest] = redFlags(patient, medicines);
  if (first !== undefined) {
    return { kind: 'review-case', reason: 'red-flag', redFlags: [first, ...rest], draft: null };
  }
  if (!redFlagsAnswered(patient)) {
    return { kind: 'review-case', reason: 'red-flags-unanswered', redFlags: [], draft: null };
  }
  return { kind: 'draft', redFlags: [], draft: draftPlan(patient, medicines, window, context) };
}
