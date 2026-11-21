import { z } from 'zod';
import draftSeed from '../../generated/seed/fake-plan.json';
import windowSeed from '../../generated/seed/fake-window.json';
import { missingSchema, utcTimeSchema, type Missing, type UtcTime } from '../contracts';
import type { Medicine, Patient, PlanLine } from '../contracts/model';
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
  | { fake: true; status: 'default'; demoDate: Missing }
  | { fake: false; status: 'verified' | 'unverified' }
);

export type DraftPlan = { status: 'draft'; fake: boolean; lines: readonly PlanLine[] };
export type FastingWindowService = (city: string, date: string) => FastingWindow;
export type DraftPlanService = (
  patient: Patient,
  medicines: readonly Medicine[],
  window: FastingWindow,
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
const fixturePlan = z.strictObject({
  status: z.literal('draft'),
  fake: z.literal(true),
  lines: z.tuple([]),
});

// U07 replaced the fasting-window stub. The seed fixture stays for tests and
// the demo clock, which read it until the team names the demo date.
export { fastingWindow } from './fasting-window';
export const fixtureFastingWindow = (): FastingWindow => fixtureWindow.parse(windowSeed);
export const draftPlan: DraftPlanService = (patient) => {
  if (!patient.fake) throw new Error('The draft stub requires a fake patient.');
  return fixturePlan.parse(draftSeed);
};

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
): CaseStart {
  const [first, ...rest] = redFlags(patient, medicines);
  if (first !== undefined) {
    return { kind: 'review-case', reason: 'red-flag', redFlags: [first, ...rest], draft: null };
  }
  if (!redFlagsAnswered(patient)) {
    return { kind: 'review-case', reason: 'red-flags-unanswered', redFlags: [], draft: null };
  }
  return { kind: 'draft', redFlags: [], draft: draftPlan(patient, medicines, window) };
}
