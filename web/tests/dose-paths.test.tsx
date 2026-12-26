// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { DailyDoses } from '../components/daily-use/doses';
import { parseUtcTime } from '../lib/contracts';
import type { DailyDose } from '../lib/daily-use/history';

const { recordDose, refresh, clock } = vi.hoisted(() => ({
  recordDose: vi.fn(), refresh: vi.fn(), clock: { now: '' as string | null },
}));
vi.mock('../lib/offline/client', async (importOriginal) => ({
  ...await importOriginal<typeof import('../lib/offline/client')>(),
  recordDose, readUnsentDoses: async () => [], forgetUnsentDose: async () => true,
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));
vi.mock('../components/patient-plan/runtime', () => ({
  usePlanClock: () => ({ time: clock.now ? new Date(clock.now) : null, clockUnavailable: clock.now === null }),
}));

beforeEach(() => {
  recordDose.mockResolvedValue('saved');
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: new EventTarget() });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  recordDose.mockReset();
  refresh.mockReset();
  Reflect.deleteProperty(navigator, 'serviceWorker');
});

const patientId = '74000000-0000-4000-8000-000000000009';
// 17:30 in Doha.
const dose = (changes: Partial<DailyDose> = {}): DailyDose => ({
  id: 'one', versionId: 'version', lineId: 'line', medicineId: 'metformin', name: 'Metformin', slot: 'night',
  scheduledAt: '2027-02-10T14:30:00.000Z', closesAt: '2027-02-10T16:30:00.000Z', log: undefined, ...changes,
});
const taken = (id: string, at: string) => ({ dose_id: id, status: 'taken', taken_at: parseUtcTime(at) } as const);
const show = (doses: DailyDose[], lang: 'en' | 'ar' = 'en') => render(<DailyDoses lang={lang} patientId={patientId} doses={doses} />);
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const button = (name: string | RegExp) => screen.queryByRole('button', { name });
const recordedWith = async (id: string, status: string, at?: number) => {
  await waitFor(() => expect(refresh).toHaveBeenCalled());
  expect(recordDose).toHaveBeenCalledWith(patientId, expect.objectContaining({ id }), status, at);
};

test.each([
  ['night', '2027-02-10T13:59:59Z', false, false], ['night', '2027-02-10T14:00:00Z', true, false],
  ['night', '2027-02-10T14:30:00Z', true, true], ['iftar', '2027-02-10T14:29:59Z', false, false],
  ['iftar', '2027-02-10T14:30:00Z', true, true],
] as const)('a %s dose at %s offers Taken: %s, Not taken: %s', (slot, now, takes, misses) => {
  clock.now = now;
  show([dose({ slot })]);
  expect(!!button('Taken')).toBe(takes);
  expect(!!button('Not taken')).toBe(misses);
  expect(!!screen.queryByText('Not time yet')).toBe(!takes);
});

test('from 30 minutes after its time the patient says when', async () => {
  clock.now = '2027-02-10T15:00:00Z';
  show([dose()]);
  expect(screen.getByText('This dose was planned for 5:30 PM. When did you take it?')).toBeTruthy();
  expect(button('Taken')).toBeNull();
  press('At its time');
  await recordedWith('one', 'taken', Date.parse('2027-02-10T14:30:30Z'));
});

test.each([['Just now', 'taken'], ['Not taken', 'not-taken']])('a past dose answered "%s"', async (answer, status) => {
  clock.now = '2027-02-10T15:00:00Z';
  show([dose()]);
  press(answer);
  await recordedWith('one', status, undefined);
});

test('changing a recorded dose after its window asks only what else happened', () => {
  clock.now = '2027-02-10T17:00:00Z';
  show([dose({ log: taken('one', '2027-02-10T14:35:00Z') })]);
  press(/^Change/);
  expect(screen.getByText('You recorded this dose as taken at 5:35 PM. Did you not take it?')).toBeTruthy();
  expect(button('At its time')).toBeNull();
  expect(button('Not taken')).toBeTruthy();
  press('No, go back');
  expect(button(/^Change/)).toBeTruthy();
});

test('an early take is recorded at the time the patient names', async () => {
  clock.now = '2027-02-10T13:00:00Z';
  show([dose()]);
  press(/^I already took it/);
  const field = screen.getByLabelText('When did you take it?');
  expect((field as HTMLInputElement).value).toBe('16:00');
  fireEvent.change(field, { target: { value: '16:10' } });
  press(/^I already took it/);
  expect(screen.getByRole('alert').textContent).toBe('That time has not come yet. Check the time.');
  expect(recordDose).not.toHaveBeenCalled();
  fireEvent.change(field, { target: { value: '15:40' } });
  press(/^I already took it/);
  await recordedWith('one', 'taken', Date.parse('2027-02-10T12:40:30Z'));
});

test('a dose taken early or not at all says what to do', () => {
  clock.now = '2027-02-10T15:00:00Z';
  show([dose({ log: taken('one', '2027-02-10T13:00:00Z') }),
    dose({ id: 'two', medicineId: 'other', log: { dose_id: 'two', status: 'not-taken', taken_at: null } })]);
  expect(screen.getByText('You took this before its time. Don’t take it again at 5:30 PM, and tell your pharmacist.')).toBeTruthy();
  expect(screen.getByText('Don’t take two doses at once to catch up. Ask your pharmacist what to do.')).toBeTruthy();
});

// The morning dose was recorded late, ten minutes before the evening dose opens.
const morning = dose({ id: 'morning', slot: 'suhoor', scheduledAt: '2027-02-10T02:00:00.000Z', log: taken('morning', '2027-02-10T13:50:00Z') });

test('a second dose of a medicine within the hour needs a yes', async () => {
  clock.now = '2027-02-10T14:20:00Z';
  show([morning, dose()]);
  expect(screen.getByText('You last took this medicine at 4:50 PM.')).toBeTruthy();
  press('Taken');
  expect(screen.getByText('You already recorded this medicine at 4:50 PM. Did you take another dose?')).toBeTruthy();
  press('No, go back');
  expect(recordDose).not.toHaveBeenCalled();
  press('Taken');
  press('Yes, another dose');
  await recordedWith('one', 'taken', Date.parse('2027-02-10T14:20:00Z'));
});

test.each([[null, 'en'], [null, 'ar']] as const)('without a clock %s (%s) no dose passes as due', (now, lang) => {
  clock.now = now;
  show([dose()], lang);
  expect(button(lang === 'en' ? 'Taken' : 'تناولتها')).toBeNull();
  expect((screen.getByLabelText(lang === 'en' ? 'When did you take it?' : 'متى تناولتها؟') as HTMLInputElement).value).toBe('');
  fireEvent.submit(screen.getByLabelText(lang === 'en' ? 'When did you take it?' : 'متى تناولتها؟').closest('form')!);
  expect(recordDose).not.toHaveBeenCalled();
});

test('without a clock the named time is recorded', async () => {
  clock.now = null;
  vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2027-02-10T15:00:00Z'));
  show([dose()]);
  fireEvent.change(screen.getByLabelText('When did you take it?'), { target: { value: '17:30' } });
  press(/^I already took it/);
  await recordedWith('one', 'taken', Date.parse('2027-02-10T14:30:30Z'));
});

test('while the clock is still loading nothing can be recorded', () => {
  clock.now = '';
  show([dose()]);
  expect(screen.queryAllByRole('button')).toEqual([]);
});

const second = dose({ id: 'two', medicineId: 'aspirin', name: 'Aspirin' });

test('doses that are due together are taken with one answer', async () => {
  clock.now = '2027-02-10T14:30:00Z';
  show([dose(), second]);
  press('I took both');
  await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
  expect(recordDose.mock.calls.map(([, { id }, status, at]) => [id, status, at]))
    .toEqual([['one', 'taken', undefined], ['two', 'taken', undefined]]);
});

test('for past doses one answer also says when', async () => {
  clock.now = '2027-02-10T16:00:00Z';
  show([dose(), second, dose({ id: 'three', medicineId: 'iron', name: 'Iron' })]);
  press('I took all 3 At its time');
  await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
  expect(recordDose.mock.calls.map(([, , , at]) => at)).toEqual(Array(3).fill(Date.parse('2027-02-10T14:30:30Z')));
});

test('one answer stays away when a dose needs its own question', () => {
  clock.now = '2027-02-10T14:30:00Z';
  show([morning, dose(), second]);
  expect(button('I took both')).toBeNull();
});

test('a failed answer for several doses stays reported after the page loads the saved ones', async () => {
  clock.now = '2027-02-10T14:30:00Z';
  recordDose.mockResolvedValueOnce('saved').mockResolvedValueOnce('refused');
  const view = show([dose(), second]);
  press('I took both');
  expect(await screen.findByRole('alert')).toBeTruthy();
  view.rerender(<DailyDoses lang="en" patientId={patientId} doses={[dose({ log: taken('one', '2027-02-10T14:30:00Z') }), second]} />);
  expect(button('I took both')).toBeNull();
  expect(screen.getByRole('alert')).toBeTruthy();
});

test('one answer leaves open a dose that would repeat at the time to record', async () => {
  // 18:25 in Doha. The other take at 17:20 is over an hour ago, but only ten minutes before 17:30.
  clock.now = '2027-02-10T15:25:00Z';
  const other = dose({ id: 'morning', slot: 'suhoor', scheduledAt: '2027-02-10T02:00:00.000Z', log: taken('morning', '2027-02-10T14:20:00Z') });
  show([other, dose(), second]);
  press('I took both At its time');
  await waitFor(() => expect(refresh).toHaveBeenCalled());
  expect(recordDose.mock.calls.map(([, { id }]) => id)).toEqual(['two']);
});

test('without a clock a taken dose can be changed to not taken but not given a new time', () => {
  clock.now = null;
  show([dose({ log: taken('one', '2027-02-10T14:35:00Z') })]);
  press(/^Change/);
  expect(screen.queryByLabelText('When did you take it?')).toBeNull();
  expect(button('Not taken')).toBeTruthy();
});
