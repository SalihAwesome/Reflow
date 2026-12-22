// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import RecordPage from '../app/[lang]/console/record/page';
import HistoryPage from '../app/[lang]/daily/history/page';
import ProfilePage from '../app/[lang]/profile/page';
import { SharedDoses } from '../components/caregiver/actions';
import { PatientBoard } from '../components/monitoring/panels';
import { demoDay } from '../lib/clock/handlers';
import { sharedPatients } from '../lib/caregiver/shared';
import { doseStatus, doseTotals, dosesOn, glucoseReadings, inUnit, recordDays, type PatientRecord } from '../lib/daily-use/history';
import { doseOccurrenceId } from '../lib/daily-use/occurrence';
import { boardSchema } from '../lib/monitoring/model';
import type { PatientPlan } from '../lib/patient-plan/model';

const { rpc, clock, savePatientProfile } = vi.hoisted(() => ({
  rpc: {} as Record<string, unknown>, clock: { now: '' }, savePatientProfile: vi.fn(),
}));
vi.mock('server-only', () => ({}));
vi.mock('../lib/supabase/session', () => ({
  readSupabaseAccessToken: async () => 'token',
  requestSupabase: async (path: string) => Response.json(rpc[path.split('/').at(-1)!] ?? null),
}));
vi.mock('../lib/supabase/actions', () => ({ signOut: vi.fn(), switchCaregiverAccount: vi.fn() }));
vi.mock('../lib/onboarding/actions', () => ({ savePatientProfile }));
vi.mock('../lib/accounts/server', () => ({ requireRole: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }), usePathname: () => '/daily/history', notFound: vi.fn(), redirect: vi.fn() }));
vi.mock('recharts', async (original) => ({ ...await original<object>(), ResponsiveContainer: () => null }));
vi.mock('../components/patient-plan/runtime', () => ({ usePlanClock: () => ({ time: new Date(clock.now), clockUnavailable: false }) }));

const day = 86_400_000;
const patientId = '75000000-0000-4000-8000-000000000001';
const line = (last: number, slot: 'suhoor' | 'iftar', name: string) => ({
  id: '75000000-0000-4000-8000-00000000001' + last, medicineId: patientId, kind: 'scheduled' as const, slot, timing: null,
  name, quantity: 1, unit: 'tablet', photo: false,
});
const plan: PatientPlan = {
  id: '75000000-0000-4000-8000-000000000002', version: 1, pharmacist: 'Demo pharmacist', scheduleKind: 'ramadan',
  lines: [line(1, 'suhoor', 'Bisoprolol 5 mg'), line(2, 'iftar', 'Metformin 500 mg')],
};
const nextPlan: PatientPlan = { ...plan, id: '75000000-0000-4000-8000-000000000003', version: 2, lines: [line(3, 'iftar', 'Metformin 850 mg')] };
const record = (changes: Partial<PatientRecord> = {}): PatientRecord => ({
  patientId, name: 'Abu Khalid', city: 'Doha', fake: true, logs: [], checkIns: [],
  versions: [{ acceptedAt: '2026-12-01T00:00:00Z', endedAt: null, plan }], ...changes,
});
const log = async (at: string, planned: PatientPlan, index: number, status: 'taken' | 'not-taken' = 'taken') => {
  const dose = dosesOn({ city: 'Doha', fake: true }, planned, new Date(at))![index];
  return { dose_id: await doseOccurrenceId(dose.line.id, dose.time), status, taken_at: status === 'taken' ? new Date(dose.time).toISOString() : null };
};
const checkIn = (last: number, occurredAt: string, value: number | null, unit: 'mg/dL' | 'mmol/L' | null) => ({
  id: '75000000-0000-4000-8000-00000000002' + last, occurredAt, value, unit, symptoms: [] as [], brokeFast: false,
});

beforeEach(() => {
  clock.now = '2026-12-20T17:00:00Z';
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(clock.now);
  for (const name of Object.keys(rpc)) delete rpc[name];
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

test.each([
  { account: 'demo', fake: true, today: '2026-12-20T17:00:00Z' },
  { account: 'real', fake: false, today: demoDay.date + 'T17:00:00Z' },
])('a dose of a $account patient keeps its record id on later days', async ({ fake, today }) => {
  const now = new Date(today);
  const ids = async (at: Date, days: number) => {
    const history = await recordDays(record({ fake }), at, days);
    const date = today.slice(0, 10);
    return history.find((entry) => entry.date === date)!.doses.map(({ id }) => id);
  };
  const same = await ids(now, 1);
  expect(same).toHaveLength(2);
  for (const later of [1, 2, 5]) expect(await ids(new Date(now.getTime() + later * day), 7)).toEqual(same);
  expect(new Set(same).size).toBe(2);
});

test('history shows what was recorded, what was not, and what is still ahead', async () => {
  const now = new Date(clock.now);
  const history = await recordDays(record({
    logs: [await log('2026-12-19T09:00:00Z', plan, 0), await log('2026-12-19T09:00:00Z', plan, 1, 'not-taken')],
  }), now, 3);
  expect(history.map(({ date }) => date)).toEqual(['2026-12-20', '2026-12-19', '2026-12-18']);
  const statuses = history.map(({ doses }) => doses.map((dose) => doseStatus(dose, now.getTime())));
  expect(statuses).toEqual([['unrecorded', 'unrecorded'], ['taken', 'not-taken'], ['unrecorded', 'unrecorded']]);
  expect(doseTotals(history, now.getTime())).toMatchObject({ taken: 1, 'not-taken': 1, unrecorded: 4, finished: 6 });

  const [{ doses: [, iftar] }] = history;
  expect(doseStatus(iftar, iftar.time - 1)).toBe('later');
  expect(doseStatus(iftar, iftar.time)).toBe('due');
  expect(doseStatus(iftar, iftar.closes)).toBe('unrecorded');
});

test('each plan answers for its own doses when a plan changes', async () => {
  const history = await recordDays(record({
    versions: [
      { acceptedAt: '2026-12-18T09:00:00Z', endedAt: '2026-12-19T09:00:00Z', plan },
      { acceptedAt: '2026-12-19T09:00:00Z', endedAt: null, plan: nextPlan },
    ],
    // Recorded after acceptance for a dose that was due before it.
    logs: [await log('2026-12-18T09:00:00Z', plan, 0)],
  }), new Date(clock.now), 4);
  expect(history.map(({ date, doses }) => [date, doses.map((dose) => dose.line.name)])).toEqual([
    ['2026-12-20', ['Metformin 850 mg']],
    ['2026-12-19', ['Bisoprolol 5 mg', 'Metformin 850 mg']],
    ['2026-12-18', ['Bisoprolol 5 mg', 'Metformin 500 mg']],
  ]);
});

test('glucose readings keep the unit that the patient entered', async () => {
  const days = await recordDays(record({ checkIns: [
    checkIn(1, '2026-12-20T10:00:00Z', 7, 'mmol/L'), checkIn(2, '2026-12-19T10:00:00Z', 65, 'mg/dL'),
    checkIn(3, '2026-12-19T12:00:00Z', 17, 'mmol/L'), checkIn(4, '2026-12-19T13:00:00Z', null, null),
  ] }), new Date(clock.now), 2);
  const readings = glucoseReadings(days);
  expect(readings.map(({ value, unit, range }) => [value, unit, range])).toEqual([
    [65, 'mg/dL', 'low'], [17, 'mmol/L', 'high'], [7, 'mmol/L', 'within'],
  ]);
  expect(readings.map((reading) => inUnit(reading, 'mg/dL'))).toEqual([65, 306, 126]);
  expect(inUnit({ value: 126, unit: 'mg/dL' }, 'mmol/L')).toBe(7);
});

test('the patient opens their history, and an empty one leads to the daily log', async () => {
  const params = Promise.resolve({ lang: 'en' });
  rpc.patient_plan = { patientId, city: 'Doha', fake: true, active: plan, approved: null };
  rpc.patient_record = record({ logs: [await log('2026-12-20T09:00:00Z', plan, 0)], checkIns: [checkIn(1, '2026-12-20T10:00:00Z', 65, 'mg/dL')] });
  rpc.patient_pharmacy = { name: 'Doha Pharmacy', phone: '+97440000000' };
  render(await HistoryPage({ params }));
  const today = screen.getByText('Sunday 20 December').closest('details')!;
  expect(within(today).getByText('1 of 2 taken')).toBeTruthy();
  expect(within(today).getByText('Below the low limit')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Print or save as PDF' })).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Call the pharmacy' }).getAttribute('href')).toBe('tel:+97440000000');
  cleanup();

  rpc.patient_record = record({ versions: [] });
  render(await HistoryPage({ params }));
  expect(screen.getByRole('link', { name: 'Open daily log' })).toBeTruthy();
  cleanup();

  rpc.patient_record = { broken: true };
  render(await HistoryPage({ params }));
  expect(screen.getByRole('alert').textContent).toBe('Your history could not load.');
});

test('the pharmacist record says when the demo account cannot open a patient', async () => {
  rpc.monitor_viewer = { id: patientId, role: 'pharmacist', alerts: [] };
  render(await RecordPage({ params: Promise.resolve({ lang: 'en' }), searchParams: Promise.resolve({ patient: patientId }) }));
  expect(screen.getByText(/The demo pharmacist can open the demo patients only/)).toBeTruthy();
});

test('a caregiver sees the strengths and what the patient recorded today', async () => {
  rpc.patient_record = record({ checkIns: null, logs: [await log('2026-12-20T09:00:00Z', plan, 0)] });
  const unnamed = { ...plan, lines: plan.lines.map((entry) => ({ ...entry, name: entry.name.split(' ')[0] })) };
  const [patient] = await sharedPatients([{ id: patientId, name: 'Abu Khalid', city: 'Doha', fake: true, active: unnamed }]);
  const doses = <SharedDoses plan={patient.active!} city="Doha" fake today={patient.today} lang="en" />;
  const view = render(doses);
  expect(screen.getByText('Bisoprolol 5 mg').closest('li')!.textContent).toMatch(/Taken/);
  expect(screen.getByText('Metformin 500 mg').closest('li')!.textContent).toMatch(/Not recorded/);

  clock.now = '2026-12-20T21:30:00Z';
  view.rerender(<SharedDoses plan={patient.active!} city="Doha" fake today={patient.today} lang="en" />);
  expect(screen.queryByText(/^Taken/)).toBeNull();
});

test('a patient without a plan is not on track, and the board can be filtered', () => {
  const patient = { fake: false, phone: null, email: null, caseId: null, alerts: [] };
  render(<PatientBoard lang="en" patients={boardSchema.parse([
    { ...patient, id: patientId, name: 'Followed', hasPlan: true },
    { ...patient, id: '75000000-0000-4000-8000-000000000009', name: 'New sign-up', hasPlan: false },
  ])} />);
  const row = screen.getByRole('heading', { name: 'New sign-up' }).closest('li')!;
  expect(within(row).getByText('No active plan')).toBeTruthy();
  expect(within(row).queryByText('On track')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /^On track/ }));
  expect(screen.getAllByRole('heading').map(({ textContent }) => textContent)).toEqual(['Followed']);
});

test('a finished profile opens as a summary and returns to it after an edit', async () => {
  const pharmacyId = '75000000-0000-4000-8000-000000000030';
  const patient = { id: patientId, language: 'en', city: 'Doha', ageYears: 62, weightKg: 71.5, pharmacyId, sex: 'female' };
  rpc.patient_onboarding = { accountId: patientId, patient, pharmacies: [{ id: pharmacyId, name: 'Doha Pharmacy' }],
    consent: true, keepPhotos: false, photoConsentId: null, fake: false };
  savePatientProfile.mockResolvedValue({ kind: 'saved', patient });
  render(await ProfilePage({ params: Promise.resolve({ lang: 'en' }) }));
  expect(screen.queryByText('Step 1 of 2')).toBeNull();
  expect(screen.getByText('71.5')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Edit details' }));
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save and continue' }));
  await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Profile saved'));
  expect(screen.getByRole('button', { name: 'Edit details' })).toBeTruthy();
});
