// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { DailyDoses as DoseList } from '../components/daily-use/doses';
import { parseUtcTime } from '../lib/contracts';
import type { DailyDose } from '../lib/daily-use/history';
import type { UnsentDose } from '../lib/offline/client';
import { planChanges } from '../lib/patient-plan/changes';
import type { PatientPlan } from '../lib/patient-plan/model';

const { recordDose, unsent, refresh, clock } = vi.hoisted(() => ({
  recordDose: vi.fn(), unsent: [] as unknown[], refresh: vi.fn(), clock: { now: '2027-02-10T14:00:00Z' },
}));
vi.mock('../lib/offline/client', async (importOriginal) => ({
  ...await importOriginal<typeof import('../lib/offline/client')>(),
  recordDose, readUnsentDoses: async () => [...unsent], forgetUnsentDose: async () => true,
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));
vi.mock('../components/patient-plan/runtime', () => ({ usePlanClock: () => ({ time: new Date(clock.now), clockUnavailable: false }) }));

beforeEach(() => {
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: new EventTarget() });
});
afterEach(() => {
  cleanup();
  recordDose.mockReset();
  refresh.mockReset();
  unsent.length = 0;
  Reflect.deleteProperty(navigator, 'serviceWorker');
});

const patientId = '74000000-0000-4000-8000-000000000009';
const DailyDoses = (props: { lang: 'en' | 'ar'; doses: DailyDose[] }) => <DoseList patientId={patientId} {...props} />;

const dose = (changes: Partial<DailyDose> = {}): DailyDose => ({
  id: '74000000-0000-4000-8000-000000000001', versionId: '74000000-0000-4000-8000-000000000002',
  lineId: '74000000-0000-4000-8000-000000000003', medicineId: 'metformin', name: 'Metformin 500 mg', slot: 'iftar',
  scheduledAt: parseUtcTime('2027-02-10T14:30:00Z'), closesAt: '2027-02-10T16:30:00Z', log: undefined, ...changes,
});
const taken = { dose_id: dose().id, status: 'taken', taken_at: parseUtcTime('2027-02-10T14:35:00Z') } as const;

test('an early dose is recorded only after the patient confirms it', async () => {
  clock.now = '2027-02-10T13:00:00Z';
  recordDose.mockResolvedValue('saved');
  render(<DailyDoses lang="en" doses={[dose()]} />);
  expect(screen.queryByRole('button', { name: 'Taken' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /^I already took it/ }));
  expect(screen.getByText(/It is planned for 5:30/)).toBeTruthy();
  expect(recordDose).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'I’ll wait' }));
  expect(screen.getByText('Not time yet')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /^I already took it/ }));
  fireEvent.click(screen.getByRole('button', { name: /^I already took it/ }));
  await waitFor(() => expect(refresh).toHaveBeenCalled());
  expect(recordDose).toHaveBeenCalledWith(patientId, expect.objectContaining({ id: dose().id }), 'taken', undefined);
});

test('a recorded dose can be undone while it is open', async () => {
  clock.now = '2027-02-10T15:00:00Z';
  recordDose.mockResolvedValue('saved');
  render(<DailyDoses lang="en" doses={[dose({ log: taken })]} />);
  expect(screen.queryByRole('button', { name: 'Taken' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /^Undo/ }));
  await waitFor(() => expect(refresh).toHaveBeenCalled());
  expect(recordDose).toHaveBeenCalledWith(patientId, expect.objectContaining({ id: dose().id }), 'cleared', undefined);
});

test('after its window a recorded dose can be corrected but not cleared', () => {
  clock.now = '2027-02-10T17:00:00Z';
  render(<DailyDoses lang="en" doses={[dose({ log: taken })]} />);
  expect(screen.queryByRole('button', { name: /^Undo/ })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /^Change/ }));
  expect(screen.getByRole('button', { name: 'Not taken' })).toHaveProperty('disabled', false);
  expect(recordDose).not.toHaveBeenCalled();
});

test('a dose recorded without internet shows as taken and says that it still has to be sent', async () => {
  clock.now = '2027-02-10T14:45:00Z';
  recordDose.mockImplementation(async () => {
    const { id, versionId, lineId, scheduledAt } = dose();
    unsent.push({ id, patientId, versionId, lineId, scheduledAt, status: 'taken', tappedAt: 1, recordedAt: '2027-02-10T15:00:00.000Z' } satisfies UnsentDose);
    return 'waiting';
  });
  render(<DailyDoses lang="en" doses={[dose()]} />);
  fireEvent.click(screen.getByRole('button', { name: 'Taken' }));
  expect(await screen.findByText(/Saved on this phone/)).toBeTruthy();
  expect(screen.getByText(/Taken at 6:00/)).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
  // Without internet a refresh would replace this page.
  expect(refresh).not.toHaveBeenCalled();

  unsent.length = 0;
  navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data: { kind: 'doses-sent' } }));
  await waitFor(() => expect(screen.queryByText(/Saved on this phone/)).toBeNull());
  expect(refresh).toHaveBeenCalledOnce();
});

test.each(['failed', 'refused'])('a %s save is reported beside the dose', async (outcome) => {
  clock.now = '2027-02-10T14:45:00Z';
  recordDose.mockResolvedValue(outcome);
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
