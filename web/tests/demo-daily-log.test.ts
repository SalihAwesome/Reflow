import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { saveDose } from '../lib/daily-use/actions';
import { readDailyDetails } from '../lib/daily-use/server';
import { loadPatientPlan } from '../lib/patient-plan/server';
import type { PatientPlan } from '../lib/patient-plan/schedule';

vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => ({ value: 'session' }) }) }));
vi.mock('../lib/patient-plan/server', () => ({ loadPatientPlan: vi.fn() }));

const patientId = '73000000-0000-4000-8000-000000000001';
const active: PatientPlan = {
  id: '73000000-0000-4000-8000-000000000002', version: 1, pharmacist: 'Demo pharmacist', scheduleKind: 'ramadan',
  lines: [{ id: '73000000-0000-4000-8000-000000000003', medicineId: patientId, kind: 'scheduled', slot: 'iftar', timing: null,
    name: 'Metformin', quantity: 2, unit: 'tablet', photo: false }],
};
const saved: Record<string, unknown>[] = [];

beforeEach(() => {
  saved.length = 0;
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.stubEnv('SUPABASE_URL', 'https://supabase.invalid');
  vi.stubEnv('SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_test');
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'sb_secret_test');
  vi.stubGlobal('fetch', vi.fn(async (url: URL, { body }: { body: string }) => {
    if (url.pathname.endsWith('/clock_account')) return Response.json(null);
    if (url.pathname.endsWith('/patient_daily_details')) return Response.json({ logs: [], openAlert: null });
    saved.push(JSON.parse(body));
    return Response.json(true);
  }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

const today = async (fake: boolean) => (await readDailyDetails(active, { city: 'Doha', fake })).doses;
const mark = (dose: { lineId: string; versionId: string; scheduledAt: string }, fake: boolean, status: 'taken' | 'cleared') => {
  vi.mocked(loadPatientPlan).mockResolvedValue({ kind: 'ready', plan: { patientId, city: 'Doha', fake, active, approved: null } });
  return saveDose({ versionId: dose.versionId, lineId: dose.lineId, scheduledAt: dose.scheduledAt, status });
};
const markTaken = (dose: Parameters<typeof mark>[0], fake: boolean) => mark(dose, fake, 'taken');

test('a demo patient can record a dose outside the Ramadan timetable', async () => {
  vi.setSystemTime('2026-12-11T16:00:00Z');
  const [dose] = (await today(true))!;
  expect(dose.scheduledAt).toMatch(/^2026-12-11T14:/);
  expect(await markTaken(dose, true)).toBe(true);
  expect(saved).toEqual([expect.objectContaining({
    line_id: dose.lineId, occurrence_id: dose.id, recorded_at: '2026-12-11T16:00:00.000Z', new_status: 'taken',
  })]);

  // Yesterday's record must not mark today's dose as taken.
  vi.setSystemTime('2026-12-12T16:00:00Z');
  const [next] = (await today(true))!;
  expect(next.id).not.toBe(dose.id);
  expect(await markTaken(dose, true)).toBe(false);
});

test('a dose can be undone until its window closes', async () => {
  vi.setSystemTime('2026-12-11T15:00:00Z');
  const [dose] = (await today(true))!;
  expect(Date.parse(dose.closesAt) - Date.parse(dose.scheduledAt)).toBe(2 * 3_600_000);
  expect(await mark(dose, true, 'cleared')).toBe(true);
  expect(saved).toEqual([{ owner_id: patientId, version_id: active.id, occurrence_id: dose.id }]);

  vi.setSystemTime(dose.closesAt);
  expect(await mark(dose, true, 'cleared')).toBe(false);
  expect(saved).toHaveLength(1);
});

test('the demo log changes day at midnight in Doha', async () => {
  const line = active.lines[0];
  const withSuhoor: PatientPlan = { ...active, lines: [line, { id: '73000000-0000-4000-8000-000000000004', medicineId: patientId,
    kind: 'scheduled', slot: 'suhoor', timing: null, name: 'Metformin', quantity: 1, unit: 'tablet', photo: false }] };
  const dosesAt = async (time: string) => {
    vi.setSystemTime(time);
    return (await readDailyDetails(withSuhoor, { city: 'Doha', fake: true })).doses!;
  };
  const dohaDay = (time: string) => new Date(Date.parse(time) + 3 * 3_600_000).toISOString().slice(0, 10);

  const before = await dosesAt('2026-12-11T20:59:00Z');
  expect(before.map(({ scheduledAt }) => dohaDay(scheduledAt))).toEqual(['2026-12-11', '2026-12-11']);
  const suhoor = before.find(({ lineId }) => lineId !== line.id)!;

  for (const time of ['2026-12-11T21:01:00Z', '2026-12-11T22:00:00Z']) {
    const after = await dosesAt(time);
    expect(after.map(({ scheduledAt }) => dohaDay(scheduledAt))).toEqual(['2026-12-12', '2026-12-12']);
    expect(after.map(({ id }) => id)).not.toContain(suhoor.id);
  }
  // A page left open since yesterday cannot record on the new day.
  vi.mocked(loadPatientPlan).mockResolvedValue({ kind: 'ready', plan: { patientId, city: 'Doha', fake: true, active: withSuhoor, approved: null } });
  expect(await saveDose({ versionId: suhoor.versionId, lineId: suhoor.lineId, scheduledAt: suhoor.scheduledAt, status: 'taken' })).toBe(false);
});

test('a real patient still has no doses outside the timetable', async () => {
  vi.setSystemTime('2026-12-11T16:00:00Z');
  expect(await today(false)).toBeNull();
  expect(await markTaken({ versionId: active.id, lineId: active.lines[0].id, scheduledAt: '2026-12-11T14:30:00.000Z' }, false)).toBe(false);
  expect(saved).toEqual([]);
});
