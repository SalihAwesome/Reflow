import { z } from 'zod';
import draftSeed from '../../generated/seed/fake-plan.json';
import windowSeed from '../../generated/seed/fake-window.json';
import { missingSchema, utcTimeSchema, type Missing, type UtcTime } from '../contracts';
import type { Medicine, Patient, PlanLine } from '../contracts/model';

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

export const fastingWindow: FastingWindowService = () => fixtureWindow.parse(windowSeed);
export const draftPlan: DraftPlanService = (patient) => {
  if (!patient.fake) throw new Error('The draft stub requires a fake patient.');
  return fixturePlan.parse(draftSeed);
};
