// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import { PlanTracker } from '../components/patient-plan/tracker';
import { type OnboardingState } from '../lib/onboarding/model';
import { planProgress, type PlanStep } from '../lib/patient-plan/progress';

type Inputs = Parameters<typeof planProgress>[0];
const id = '71000000-0000-4000-8000-000000000001';
const onboarding: Extract<OnboardingState, { kind: 'ready' }> = {
  kind: 'ready', accountId: id, patient: { id, city: 'Doha', language: 'en', ageYears: 45, weightKg: 80, pharmacyId: id },
  pharmacies: [{ id, name: 'Demo pharmacy' }], fake: false, consent: true, keepPhotos: false, photoConsentId: null,
  window: { kind: 'unavailable' },
};
const version = { id, version: 1, pharmacist: 'Demo pharmacist', lines: [] };
const availablePlan = {
  kind: 'ready', plan: { patientId: id, city: 'Doha', fake: false, active: null, approved: null },
  realtime: { url: '', accessToken: '' },
} as const;
const intake = { id, selections: [], submitted: false };
const waiting = {
  kind: 'ready', data: { id, status: 'draft', category: 'low', redFlags: [], fastAnyway: false, medicineProductIds: ['metformin'] },
} satisfies Inputs['waiting'];
const defaults: Inputs = { onboarding, scan: { kind: 'scan' }, waiting: { kind: 'empty' }, plan: availablePlan };
const scenarios: { name: string; input: Partial<Inputs>; current: PlanStep | null; done: PlanStep[]; href: string }[] = [
  { name: 'new profile', input: { onboarding: { ...onboarding, patient: null }, scan: null }, current: 'profile', done: [], href: '/profile' },
  { name: 'missing consent', input: { onboarding: { ...onboarding, keepPhotos: null }, scan: null },
    current: 'consent', done: ['profile'], href: '/profile?step=consent' },
  { name: 'no scan', input: {}, current: 'scan', done: ['profile', 'consent'], href: '/scan' },
  { name: 'scan saved', input: { scan: { kind: 'ready', intake } }, current: 'health',
    done: ['profile', 'consent', 'scan'], href: '/health' },
  { name: 'draft waiting', input: { waiting, scan: { kind: 'ready', intake: { ...intake, submitted: true } } },
    current: 'draft', done: ['profile', 'consent', 'scan', 'health'], href: '/draft' },
  { name: 'waiting case establishes scan and submission', input: { waiting, scan: { kind: 'unavailable' } },
    current: 'draft', done: ['profile', 'consent', 'scan', 'health'], href: '/draft' },
  { name: 'approved plan held for another check', input: { scan: { kind: 'ready', intake: { ...intake, submitted: true } },
    plan: { ...availablePlan, plan: { ...availablePlan.plan, reviewHold: true } } },
  current: 'draft', done: ['profile', 'consent', 'scan', 'health'], href: '/draft' },
  { name: 'plan approved', input: { scan: { kind: 'ready', intake: { ...intake, submitted: true } },
    plan: { ...availablePlan, plan: { ...availablePlan.plan, approved: version } } },
  current: 'plan', done: ['profile', 'consent', 'scan', 'health', 'draft'], href: '/plan' },
  { name: 'intake unknown', input: { scan: { kind: 'unavailable' }, waiting: { kind: 'unavailable' } },
    current: null, done: ['profile', 'consent'], href: '/' },
  { name: 'approval unknown after submission', input: { scan: { kind: 'ready', intake: { ...intake, submitted: true } },
    waiting: { kind: 'unavailable' }, plan: { kind: 'unavailable' } },
  current: null, done: ['profile', 'consent', 'scan', 'health'], href: '/' },
  { name: 'profile unknown', input: { onboarding: { kind: 'unavailable' }, scan: null, waiting: { kind: 'unavailable' } },
    current: null, done: [], href: '/' },
];

afterEach(cleanup);

test.each(scenarios)('$name shows the next action and only confirmed progress', ({ input, current, done, href }) => {
  const progress = planProgress({ ...defaults, ...input })!;
  expect(progress.current).toBe(current);
  expect(progress.steps.filter(({ status }) => status === 'done').map(({ id }) => id)).toEqual(done);
  expect(progress.steps.filter(({ status }) => status === 'upcoming')).toHaveLength(6 - done.length - Number(!!current));
  render(<PlanTracker lang="en" progress={progress} />);
  expect(screen.getByRole('link').getAttribute('href')).toBe(href);
  expect(document.querySelectorAll('[aria-current="step"]')).toHaveLength(Number(!!current));
});

test('hides the tracker when the plan is active, including when a newer plan is available', () => {
  const plan = { ...availablePlan, plan: { ...availablePlan.plan, active: version, approved: { ...version, version: 2 } } };
  expect(planProgress({ ...defaults, plan })).toBeNull();
});
