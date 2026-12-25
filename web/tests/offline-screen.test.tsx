// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { OfflineScreen } from '../components/offline/offline-screen';
import { appClock } from '../lib/clock';
import { saveClockCorrection } from '../lib/clock/saved';
import type { SavedPlan } from '../lib/offline/client';

vi.mock('server-only', () => ({}));
const route = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ usePathname: () => window.location.pathname, useRouter: () => route }));
const client = vi.hoisted(() => ({ saved: null as unknown, recordDose: vi.fn(async () => 'waiting') }));
vi.mock('../lib/offline/client', async (importOriginal) => ({
  ...await importOriginal<typeof import('../lib/offline/client')>(),
  readSavedPlan: async () => client.saved, recordDose: client.recordDose, readUnsentDoses: async () => [], sendUnsentDoses: async () => true,
}));

const id = (n: number) => '76000000-0000-4000-8000-00000000000' + n;
const saved: SavedPlan = {
  lang: 'en', savedAt: '2027-02-10T10:00:00.000Z', logs: [], logsAt: '2027-02-10T10:00:00.000Z',
  plan: { patientId: id(1), city: 'Doha', fake: false, active: { id: id(2), version: 1, pharmacist: 'Dr Fixture', scheduleKind: 'ramadan', lines: [{
    id: id(3), medicineId: id(4), kind: 'scheduled', slot: 'iftar', timing: null, name: 'Metformin', quantity: 1, unit: 'tablet', photo: false,
  }] } },
};

beforeEach(() => {
  client.saved = saved;
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
  // The phone's clock is an hour behind. Only a clock restored from the last visit shows the right schedule.
  const phoneTime = Date.parse('2027-02-10T09:00:00Z');
  vi.spyOn(Date, 'now').mockReturnValue(phoneTime);
  vi.spyOn(appClock, 'isSynced').mockReturnValue(true);
  vi.spyOn(appClock, 'now');
  vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const openAt = (path: string, lang: 'en' | 'ar' = 'en') => {
  window.history.replaceState(null, '', path);
  return render(<OfflineScreen lang={lang} />);
};

test('the daily log lets the patient record today\'s doses from the saved plan', async () => {
  openAt('/daily');
  expect(await screen.findByText(/This is the plan saved on this phone on 10 February/)).toBeTruthy();
  expect(await screen.findByRole('button', { name: /^I already took it/ }, { timeout: 3_000 })).toBeTruthy();
  expect(screen.getAllByText('Metformin').length).toBeGreaterThan(0);
  expect(screen.queryByText(/has not received today’s records/)).toBeNull();
});

test.each([null, '2027-02-09T19:00:00.000Z'])('the daily log warns when the last records are from %s', async (logsAt) => {
  client.saved = { ...saved, logsAt };
  openAt('/daily');
  expect(await screen.findByText(/has not received today’s records/, undefined, { timeout: 3_000 })).toBeTruthy();
  expect(await screen.findByRole('button', { name: /^I already took it/ })).toBeTruthy();
});

test('the tabs work without a page load', async () => {
  openAt('/');
  await screen.findByRole('heading', { level: 1, name: 'Today' });
  fireEvent.click(screen.getByRole('link', { name: 'Plan' }));
  expect(window.location.pathname).toBe('/plan');
  cleanup();
  render(<OfflineScreen lang="en" />);
  expect(await screen.findByText('Dr Fixture')).toBeTruthy();
});

test('fasting help opens without internet, also when no plan is saved', async () => {
  client.saved = null;
  openAt('/ar/daily/break-fast', 'ar');
  expect(screen.getByRole('heading', { level: 1, name: 'أفطِر' })).toBeTruthy();
  expect(screen.getByRole('link', { name: /٩٩٩/ }).getAttribute('href')).toBe('tel:999');
});

test.each(['/profile', '/devices', '/console'])('%s says that it needs the internet', async (path) => {
  openAt(path);
  expect(await screen.findByText('This page needs the internet.')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
});

test('an ended plan does not come back without internet', async () => {
  client.saved = { ...saved, plan: { ...saved.plan, active: null } };
  openAt('/plan');
  expect(await screen.findByText(/You had no active plan/)).toBeTruthy();
  await waitFor(() => expect(screen.queryByText('Dr Fixture')).toBeNull());
});

test('the clock correction is saved for a start without internet', () => {
  vi.spyOn(appClock, 'correction').mockReturnValue(3_600_000);
  saveClockCorrection();
  const restore = vi.spyOn(appClock, 'restore');
  openAt('/');
  expect(restore).toHaveBeenCalledWith(3_600_000);
});

test('a phone that cannot tell the time asks when each dose was taken', async () => {
  vi.spyOn(appClock, 'isSynced').mockReturnValue(false);
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
  openAt('/daily');
  await vi.waitFor(() => screen.getAllByText('Metformin'));
  await act(() => vi.advanceTimersByTimeAsync(13_000));
  const field = screen.getByLabelText('When did you take it?');
  vi.useRealTimers();
  expect(screen.queryByRole('button', { name: 'Taken' })).toBeNull();
  fireEvent.change(field, { target: { value: '00:00' } });
  fireEvent.click(screen.getByRole('button', { name: /^I already took it/ }));
  await waitFor(() => expect(client.recordDose).toHaveBeenCalledWith(
    id(1), expect.objectContaining({ medicineId: id(4) }), 'taken', expect.any(Number)));
});
