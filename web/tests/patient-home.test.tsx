// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import DailyPage from '../app/[lang]/daily/page';
import Home from '../app/[lang]/page';
import PlanPage from '../app/[lang]/plan/page';
import { acceptPatientPlan } from '../lib/patient-plan/actions';
import { loadOnboarding } from '../lib/onboarding/server';
import { loadPatientPlan } from '../lib/patient-plan/server';

const { request } = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/navigation', async (importOriginal) => ({
  ...await importOriginal<typeof import('next/navigation')>(),
  useRouter: () => ({ refresh: vi.fn() }),
}));
vi.mock('../lib/supabase/session', () => ({
  readSupabaseAccessToken: async () => 'test-session', requestSupabase: request, requestSupabaseAsService: vi.fn(),
}));
vi.mock('../lib/patient-plan/server', () => ({ loadPatientPlan: vi.fn() }));
vi.mock('../lib/onboarding/server', () => ({ loadOnboarding: vi.fn() }));
vi.mock('../lib/daily-use/server', () => ({
  readDailyDetails: async () => ({ openAlert: null, doses: [] }), needsGlucoseChecks: () => false,
}));

const id = '71000000-0000-4000-8000-000000000001';
const version = { id, version: 1, pharmacist: 'Demo pharmacist', lines: [] };
const lang = { params: Promise.resolve({ lang: 'en' }) };
const held = 'Your pharmacist needs to check your new plan again. You can accept it after that.';
const ready = { patientId: id, city: 'Doha', fake: false, approved: null, reviewHold: true };

vi.stubGlobal('EventSource', class { addEventListener() {} close() {} });
afterEach(cleanup);

test('a patient keeps the current plan and learns that the new one is held', async () => {
  vi.mocked(loadPatientPlan).mockResolvedValue({ kind: 'ready', plan: { ...ready, active: version } });
  for (const page of [Home, PlanPage]) {
    render(await page(lang));
    expect(screen.getByText(held)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Accept this plan' })).toBeNull();
    cleanup();
  }
  render(await PlanPage(lang));
  expect(screen.getByRole('heading', { name: 'Active plan' })).toBeTruthy();
});

test.each([
  ['forbidden', 'empty', 'Open profile', '/profile'], ['unavailable', 'unavailable', 'Try again', '/'],
] as const)('Home with a %s account offers a working next step', async (account, plan, action, href) => {
  vi.mocked(loadPatientPlan).mockResolvedValue({ kind: plan });
  vi.mocked(loadOnboarding).mockResolvedValue({ kind: account });
  request.mockResolvedValue(Response.json(null));
  render(await Home(lang));
  expect(screen.getByRole('link', { name: action }).getAttribute('href')).toBe(href);
});

test('the daily log puts today’s doses before the check-in', async () => {
  vi.mocked(loadPatientPlan).mockResolvedValue({ kind: 'ready', plan: { ...ready, active: version } });
  render(await DailyPage(lang));
  expect(screen.getAllByRole('heading', { level: 2 }).map(({ textContent }) => textContent))
    .toEqual(['Today’s doses', 'Log glucose and symptoms', 'Religious guidance']);
});

test.each([['review-required', 'held'], [null, 'stale']] as const)('accepting a plan refused with hint %s reports %s', async (hint, result) => {
  request.mockResolvedValueOnce(Response.json({ code: '55000', message: 'Refused', hint }, { status: 400 }));
  const form = new FormData();
  form.set('version', id);
  expect(await acceptPatientPlan('idle', form)).toBe(result);
});
