// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import Home from '../app/[lang]/page';
import PlanPage from '../app/[lang]/plan/page';
import { MedicinesLeft } from '../components/stock/card';
import { loadPatientPlan } from '../lib/patient-plan/server';
import { stockCopy } from '../lib/stock/copy';
import { stockLevel, type Stock } from '../lib/stock/model';

const { request } = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/navigation', async (importOriginal) => ({
  ...await importOriginal<typeof import('next/navigation')>(), useRouter: () => ({ refresh: vi.fn() }),
}));
vi.mock('../lib/supabase/session', () => ({
  readSupabaseAccessToken: async () => 'session', requestSupabase: request, requestSupabaseAsService: vi.fn(),
}));
vi.mock('../lib/patient-plan/server', () => ({ loadPatientPlan: vi.fn() }));
vi.mock('../lib/daily-use/server', () => ({
  readDailyDetails: async () => ({ openAlert: null, doses: [] }), needsGlucoseChecks: () => false,
}));

const id = '73000000-0000-4000-8000-000000000001';
const medicine = (values: Partial<Stock> = {}): Stock => ({
  medicineId: id, name: 'Metformin', strength: '500 mg', perDose: 1, left: 20, dosesPerDay: 2, daysLeft: 10,
  countedAt: '2026-12-25T08:00:00+00:00', ...values,
});
const uncounted = medicine({ perDose: null, left: null, daysLeft: null, countedAt: null });
const sent = () => request.mock.calls.filter(([path]) => path === '/rest/v1/rpc/set_medicine_stock').map(([, body]) => body);

vi.stubGlobal('EventSource', class { addEventListener() {} close() {} });
beforeEach(() => { request.mockReset().mockImplementation(async () => Response.json(true)); });
afterEach(cleanup);

test.each([
  [uncounted, 'uncounted'], [medicine({ daysLeft: 8 }), 'enough'], [medicine({ daysLeft: 7 }), 'low'],
  [medicine({ left: 0.5, daysLeft: 0 }), 'low'], [medicine({ left: 0, daysLeft: 0 }), 'none'],
])('a week or less is low and an empty count is none', (entry, level) => {
  expect(stockLevel(entry)).toBe(level);
});

function fill(units: string, perDose: string) {
  fireEvent.change(screen.getByLabelText('Units you have now'), { target: { value: units } });
  fireEvent.change(screen.getByLabelText('Units you take each time'), { target: { value: perDose } });
  fireEvent.click(screen.getByRole('button', { name: 'Save count' }));
}

test('the patient counts a medicine with Arabic digits and halves', async () => {
  render(<MedicinesLeft lang="en" stock={[uncounted]} />);
  expect(screen.getByText('Not counted yet.')).toBeTruthy();
  fill('١٠٫٥', '1.5');
  expect((await screen.findByRole('status')).textContent).toBe('The count is saved.');
  expect(sent()).toEqual([{ medicine: id, units: 10.5, per_dose: 1.5 }]);
});

test.each([['', '1'], ['-1', '1'], ['10', '0'], ['10', '0.3']])('%s units at %s each time are refused', async (units, perDose) => {
  render(<MedicinesLeft lang="en" stock={[uncounted]} />);
  fill(units, perDose);
  expect((await screen.findByRole('alert')).textContent).toBe(stockCopy.en.invalid);
  expect(sent()).toEqual([]);
});

test('the patient removes a count', async () => {
  render(<MedicinesLeft lang="en" stock={[medicine()]} />);
  expect(screen.getByText('Units left: 20 · Days left: 10')).toBeTruthy();
  expect(screen.getByText('Correct the count')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Remove the count' }));
  expect((await screen.findByRole('status')).textContent).toBe('The count is removed.');
  expect(sent()).toEqual([{ medicine: id, units: null, per_dose: null }]);
});

const stock = [medicine({ daysLeft: 3, left: 6 }), medicine({ medicineId: id.replace(/1$/, '2'), name: 'Empty', strength: null, left: 0, daysLeft: 0 }),
  medicine({ medicineId: id.replace(/1$/, '3'), name: 'Plenty' })];
const plan = { kind: 'ready' as const, plan: {
  patientId: id, city: 'Doha' as const, fake: false, approved: null, reviewHold: false,
  active: { id, version: 1, pharmacist: 'Demo pharmacist', lines: [] },
} };
const lang = { params: Promise.resolve({ lang: 'en' }) };

function pages() {
  vi.mocked(loadPatientPlan).mockResolvedValue(plan);
  request.mockImplementation(async (path: string) => Response.json(
    path.endsWith('medicine_stock') ? stock : path.endsWith('chat_list') ? [] : null));
}

test('Home warns about the medicines that run low', async () => {
  pages();
  render(await Home(lang));
  const warning = screen.getByRole('region', { name: 'Medicine running low' });
  expect([...warning.querySelectorAll('li')].map(({ textContent }) => textContent))
    .toEqual(['Metformin 500 mg: days left 3.', 'Empty: none left.']);
  expect(screen.getByRole('link', { name: 'Messages with your pharmacist' }).getAttribute('href')).toBe('/chat');
});

test('the plan page lists the medicines and says which have run out', async () => {
  pages();
  render(await PlanPage(lang));
  expect(screen.getByRole('heading', { name: 'Medicines you have left' })).toBeTruthy();
  expect(screen.getByText(stockCopy.en.none)).toBeTruthy();
  expect(screen.getByText(stockCopy.en.low)).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Messages with your pharmacist' })).toBeTruthy();
});
