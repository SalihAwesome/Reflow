// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import Home from '../app/[lang]/page';
import DailyPage from '../app/[lang]/daily/page';
import { DailyCheckIn } from '../components/daily-use/check-in';
import { BreakFastGuide } from '../components/daily-use/guide';
import { saveCheckIn } from '../lib/daily-use/actions';
import { readDailyDetails } from '../lib/daily-use/server';
import { loadPatientPlan } from '../lib/patient-plan/server';
import thresholds from '../../shared/clinical/break-fast.json';

vi.mock('server-only', () => ({}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('../lib/patient-plan/server', () => ({ loadPatientPlan: vi.fn(async () => ({ kind: 'sign-in' })) }));
vi.mock('../lib/daily-use/server', () => ({ needsGlucoseChecks: () => false, readDailyDetails: vi.fn() }));
vi.mock('../lib/daily-use/actions', () => ({ saveCheckIn: vi.fn(async () => true) }));
vi.mock('../components/patient-plan/runtime', () => ({ PlanUpdates: () => null, usePlanClock: () => ({ time: null, clockUnavailable: false }) }));

afterEach(() => { cleanup(); vi.clearAllMocks(); });

test.each([
  ['65', 'mg/dL', true], ['3.5', 'mmol/L', true], ['310', 'mg/dL', true],
  ['17.0', 'mmol/L', true], ['100', 'mg/dL', false],
])('checks a meter reading of %s %s', async (reading, unit, danger) => {
  render(<DailyCheckIn lang="en" />);
  fireEvent.change(screen.getByLabelText('Meter reading'), { target: { value: reading } });
  fireEvent.change(screen.getByLabelText('Glucose unit'), { target: { value: unit } });
  fireEvent.click(screen.getByRole('button', { name: 'Save check-in' }));
  await screen.findByText('Check-in saved');
  expect(Boolean(screen.queryByRole('heading', { name: 'Break your fast' }))).toBe(danger);
  expect(Boolean(screen.queryByRole('alert', { name: 'Red alert' }))).toBe(danger);
});

test('opens the guide and raises a red alert for shaking without a meter reading', async () => {
  render(<DailyCheckIn lang="en" />);
  fireEvent.click(screen.getByRole('checkbox', { name: 'Shaking' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save check-in' }));
  expect(await screen.findByRole('heading', { name: 'Break your fast' })).toBeTruthy();
  expect(screen.getByRole('alert', { name: 'Red alert' })).toBeTruthy();
});

test.each([['75', 'Shaking'], ['100', 'Fainting']])('raises a red alert for %s mg/dL with %s', async (reading, symptom) => {
  render(<DailyCheckIn lang="en" />);
  fireEvent.change(screen.getByLabelText('Meter reading'), { target: { value: reading } });
  fireEvent.click(screen.getByRole('checkbox', { name: symptom }));
  fireEvent.click(screen.getByRole('button', { name: 'Save check-in' }));
  await screen.findByText('Check-in saved');
  expect(screen.getByRole('heading', { name: 'Break your fast' })).toBeTruthy();
  expect(screen.getByRole('alert', { name: 'Red alert' })).toBeTruthy();
});

test('keeps mmol/L selected for two consecutive saves', async () => {
  render(<DailyCheckIn lang="en" />);
  const unit = screen.getByLabelText<HTMLSelectElement>('Glucose unit');
  const reading = screen.getByLabelText<HTMLInputElement>('Meter reading');
  fireEvent.change(unit, { target: { value: 'mmol/L' } });
  for (let index = 1; index <= 2; index++) {
    fireEvent.change(reading, { target: { value: '5.6' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save check-in' }));
    await screen.findByText('Check-in saved');
    expect(unit.value).toBe('mmol/L');
    expect(reading.value).toBe('');
    expect(saveCheckIn).toHaveBeenNthCalledWith(index, expect.objectContaining({ reading: { value: 5.6, unit: 'mmol/L' } }));
  }
  expect(screen.queryByRole('alert', { name: 'Red alert' })).toBeNull();
});

test('an active patient can submit a check-in when the dose details fail', async () => {
  vi.mocked(loadPatientPlan).mockResolvedValueOnce({
    kind: 'ready',
    plan: {
      patientId: '22000000-0000-4000-8000-000000000001', city: 'Doha', fake: true, approved: null,
      active: { id: '22000000-0000-4000-8000-000000000005', version: 1, pharmacist: 'Demo Pharmacist', lines: [] },
    },
    realtime: { url: 'ws://localhost', accessToken: 'fake-session' },
  });
  vi.mocked(readDailyDetails).mockRejectedValueOnce(new Error('Dose details unavailable'));
  render(await DailyPage({ params: Promise.resolve({ lang: 'en' }) }));
  expect(screen.getByRole('link', { name: 'Try again' })).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Meter reading'), { target: { value: '65' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save check-in' }));
  await screen.findByText('Check-in saved');
  expect(screen.getByRole('alert', { name: 'Red alert' })).toBeTruthy();
});

test('uses the shared thresholds to show the clinical draft in both units', () => {
  render(<BreakFastGuide lang="en" />);
  for (const side of ['low', 'high'] as const) {
    const limit = thresholds.limits[side];
    expect(screen.getByText(new RegExp(`${limit.mgdl} mg/dL \\(${limit.mmol} mmol/L\\)`))).toBeTruthy();
  }
});

test('keeps clinical thresholds out of the safety and check-in components', () => {
  const source = ['guide.tsx', 'check-in.tsx'].map((file) =>
    readFileSync(`components/daily-use/${file}`, 'utf8')).join('\n');
  for (const limit of Object.values(thresholds.limits).flatMap(Object.values)) {
    const literal = String(limit).replace('.', '\\.');
    expect(source).not.toMatch(new RegExp(`(?<![\\d.])${literal}(?![\\d.])`));
  }
});

test('opens the safety screen in one tap from home without signing in', async () => {
  render(await Home({ params: Promise.resolve({ lang: 'en' }) }));
  await waitFor(() => expect(screen.getByRole('link', { name: 'Break your fast' }).getAttribute('href')).toBe('/daily/break-fast'));
});
