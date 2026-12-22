// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { DailyDoses, type DailyDose } from '../components/daily-use/doses';
import { parseUtcTime } from '../lib/contracts';
import { planChanges } from '../lib/patient-plan/changes';
import type { PatientPlan } from '../lib/patient-plan/model';

const { saveDose, refresh, clock } = vi.hoisted(() => ({
  saveDose: vi.fn(), refresh: vi.fn(), clock: { now: '2027-02-10T14:00:00Z' },
}));
vi.mock('../lib/daily-use/actions', () => ({ saveDose }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));
vi.mock('../components/patient-plan/runtime', () => ({ usePlanClock: () => ({ time: new Date(clock.now), clockUnavailable: false }) }));

afterEach(() => { cleanup(); saveDose.mockReset(); refresh.mockReset(); });

const dose = (changes: Partial<DailyDose> = {}): DailyDose => ({
  id: '74000000-0000-4000-8000-000000000001', versionId: '74000000-0000-4000-8000-000000000002',
  lineId: '74000000-0000-4000-8000-000000000003', name: 'Metformin 500 mg', slot: 'iftar',
  scheduledAt: parseUtcTime('2027-02-10T14:30:00Z'), closesAt: '2027-02-10T16:30:00Z', log: undefined, ...changes,
});
const taken = { dose_id: dose().id, status: 'taken', taken_at: parseUtcTime('2027-02-10T14:35:00Z') } as const;

test('an early dose is recorded only after the patient confirms it', async () => {
  clock.now = '2027-02-10T13:00:00Z';
  saveDose.mockResolvedValue(true);
  render(<DailyDoses lang="en" doses={[dose()]} />);
  expect(screen.queryByRole('button', { name: 'Taken' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /I took this early/ }));
  expect(screen.getByText(/This dose is planned for 5:30/)).toBeTruthy();
  expect(saveDose).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'No, go back' }));
  expect(screen.getByRole('button', { name: /I took this early/ })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /I took this early/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Yes, I took it' }));
  await waitFor(() => expect(refresh).toHaveBeenCalled());
  expect(saveDose).toHaveBeenCalledWith(expect.objectContaining({ status: 'taken' }));
});

test('a recorded dose can be undone while it is open', async () => {
  clock.now = '2027-02-10T15:00:00Z';
  saveDose.mockResolvedValue(true);
  render(<DailyDoses lang="en" doses={[dose({ log: taken })]} />);
  expect(screen.queryByRole('button', { name: 'Taken' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /^Undo/ }));
  await waitFor(() => expect(refresh).toHaveBeenCalled());
  expect(saveDose).toHaveBeenCalledWith(expect.objectContaining({ status: 'cleared' }));
});

test('after its window a recorded dose can be corrected but not cleared', () => {
  clock.now = '2027-02-10T17:00:00Z';
  render(<DailyDoses lang="en" doses={[dose({ log: taken })]} />);
  expect(screen.queryByRole('button', { name: /^Undo/ })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /^Change/ }));
  expect(screen.getByRole('button', { name: 'Not taken' })).toHaveProperty('disabled', false);
  expect(saveDose).not.toHaveBeenCalled();
});

test('a failed save is reported beside the dose', async () => {
  clock.now = '2027-02-10T15:00:00Z';
  saveDose.mockRejectedValue(new Error('offline'));
  render(<DailyDoses lang="en" doses={[dose()]} />);
  fireEvent.click(screen.getByRole('button', { name: 'Taken' }));
  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(refresh).not.toHaveBeenCalled();
});

test('doses are grouped by the time of day', () => {
  render(<DailyDoses lang="en" doses={[dose({ id: 'a', slot: 'night', name: 'Levodopa' }), dose({ id: 'b', slot: 'suhoor' }), dose({ id: 'c', slot: null })]} />);
  expect(screen.getAllByRole('heading', { level: 3 }).map(({ textContent }) => textContent)).toEqual(['Suhoor', 'Night', 'Other scheduled times']);
  const night = screen.getByRole('heading', { name: 'Night' }).closest('section')!;
  expect(within(night).getAllByText('Levodopa').length).toBeGreaterThan(0);
});

test('a new plan names what it adds, changes and leaves out', () => {
  const line = { photo: false, kind: 'scheduled', slot: 'iftar', timing: null, quantity: 1, unit: 'tablet' } as const;
  const plan = (lines: PatientPlan['lines']): PatientPlan => ({ id: dose().versionId, version: 1, pharmacist: 'Fixture', lines });
  const before = plan([
    { ...line, id: 'a', medicineId: 'a', productId: 'metformin', name: 'Metformin' },
    { ...line, id: 'b', medicineId: 'b', productId: 'aspirin', name: 'Aspirin' },
    { ...line, id: 'c', medicineId: 'c', productId: 'warfarin', name: 'Warfarin' },
  ]);
  const after = plan([
    { ...line, id: 'd', medicineId: 'd', productId: 'metformin', name: 'Metformin', slot: 'suhoor' },
    { ...line, id: 'e', medicineId: 'e', productId: 'aspirin', name: 'Aspirin' },
    { ...line, id: 'f', medicineId: 'f', productId: 'insulin', name: 'Insulin' },
  ]);
  expect(planChanges(before, after)).toEqual([
    { kind: 'removed', name: 'Warfarin' }, { kind: 'moved', name: 'Metformin' }, { kind: 'added', name: 'Insulin' },
  ]);
  expect(planChanges(before, before)).toEqual([]);
});
