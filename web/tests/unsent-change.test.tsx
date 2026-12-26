// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import Home from '../app/[lang]/page';
import PlanPage from '../app/[lang]/plan/page';
import { loadScanIntake, loadWaitingCase } from '../lib/intake/server';
import { loadPatientPlan } from '../lib/patient-plan/server';

vi.mock('server-only', () => ({}));
vi.mock('next/navigation', async (importOriginal) => ({
  ...await importOriginal<typeof import('next/navigation')>(), useRouter: () => ({ refresh: vi.fn() }),
}));
vi.mock('../lib/patient-plan/server', () => ({ loadPatientPlan: vi.fn() }));
vi.mock('../lib/onboarding/server', () => ({ loadOnboarding: vi.fn() }));
vi.mock('../lib/intake/server', () => ({ loadWaitingCase: vi.fn(), loadScanIntake: vi.fn() }));
vi.mock('../lib/daily-use/server', () => ({ readDailyDetails: async () => ({ openAlert: null, doses: [] }) }));

vi.stubGlobal('EventSource', class { addEventListener() {} close() {} });
afterEach(cleanup);

const id = '71000000-0000-4000-8000-000000000001';
const version = { id, version: 1, pharmacist: 'Demo pharmacist', lines: [] };
const ready = { patientId: id, city: 'Doha', fake: false, approved: null, reviewHold: false, active: version };
const notice = 'Your pharmacist hasn’t received your new medicine list yet. Answer the health questions to send it.';
type Plan = Extract<Awaited<ReturnType<typeof loadPatientPlan>>, { kind: 'ready' }>['plan'];

beforeEach(() => {
  vi.mocked(loadPatientPlan).mockResolvedValue({ kind: 'ready', plan: ready as Plan });
  vi.mocked(loadWaitingCase).mockResolvedValue({ kind: 'empty' } as Awaited<ReturnType<typeof loadWaitingCase>>);
  vi.mocked(loadScanIntake).mockResolvedValue({ kind: 'ready', intake: { submitted: false } } as Awaited<ReturnType<typeof loadScanIntake>>);
});

const pages = [['Home', Home], ['Plan', PlanPage]] as const;
const open = async (Page: typeof Home, lang = 'en') => render(await Page({ params: Promise.resolve({ lang }) }));

test.each(pages)('%s warns that the new medicine list was not sent', async (_name, Page) => {
  await open(Page);
  expect(screen.getByText(notice)).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Answer health questions' }).getAttribute('href')).toBe('/health');
});

test.each(pages)('%s says it in Arabic too', async (_name, Page) => {
  await open(Page, 'ar');
  expect(screen.getByRole('link', { name: 'أجب عن الأسئلة الصحية' }).getAttribute('href')).toBe('/ar/health');
});

test.each([
  ['the answers were sent', () => vi.mocked(loadScanIntake).mockResolvedValue({ kind: 'ready', intake: { submitted: true } } as Awaited<ReturnType<typeof loadScanIntake>>)],
  ['nothing was scanned', () => vi.mocked(loadScanIntake).mockResolvedValue({ kind: 'scan' })],
  ['the scan could not load', () => vi.mocked(loadScanIntake).mockResolvedValue({ kind: 'unavailable' })],
  ['the case could not load', () => vi.mocked(loadWaitingCase).mockResolvedValue({ kind: 'unavailable' })],
  ['a new plan waits for the patient', () => vi.mocked(loadPatientPlan).mockResolvedValue({ kind: 'ready', plan: { ...ready, approved: version } as Plan })],
  ['the plan is held', () => vi.mocked(loadPatientPlan).mockResolvedValue({ kind: 'ready', plan: { ...ready, reviewHold: true } as Plan })],
])('no warning when %s', async (_why, change) => {
  change();
  for (const [, Page] of pages) {
    await open(Page);
    expect(screen.queryByText(notice)).toBeNull();
    cleanup();
  }
});
