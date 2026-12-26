import { beforeEach, describe, expect, test, vi } from 'vitest';
import demoMedicines from '../../supabase/seed/fake-abu-khalid-medicines.json';
import demoRisk from '../../supabase/seed/fake-risk-answers.json';
import { demoDay } from '../lib/clock/handlers';
import { parseMedicineId, parseUtcTime } from '../lib/contracts';
import type { Medicine } from '../lib/contracts/model';
import { draftPlan, fastingWindow, riskScore } from '../lib/engine';
import * as access from '../app/api/app/access/route';
import * as checkIn from '../app/api/app/check-in/route';
import * as review from '../app/api/app/console/route';
import * as health from '../app/api/app/health/route';
import * as reports from '../app/api/app/reports/route';

const { request, service, cleanup, session } = vi.hoisted(() => ({
  request: vi.fn(), service: vi.fn(), cleanup: vi.fn(), session: { token: 'fake-session' as string | undefined },
}));
vi.mock('server-only', () => ({}));
vi.mock('../lib/supabase/session', () => ({
  readSupabaseAccessToken: async () => session.token, requestSupabase: request, requestSupabaseAsService: service,
}));
vi.mock('../lib/storage/box-photos', () => ({ deleteUnkeptPhotos: cleanup }));

type Role = 'patient' | 'pharmacist' | 'admin';
type Answers = Record<string, () => unknown>;
const staff = { id: 'd0000000-0000-4000-8000-000000000002', name: 'Demo Pharmacist', licence: 'demo-licence' };
const patientId = 'd0000000-0000-4000-8000-000000000004';
const pharmacyId = 'd0000000-0000-4000-8000-000000000001';
const intakeId = '2188ea6c-9e4d-4d92-8c3d-2d17a496eba5';
const caseId = '72000000-0000-4000-8000-000000000001';
const versionId = '72000000-0000-4000-8000-000000000002';
const medicineId = '26000000-0000-4000-8000-000000000003';
const requestId = '20000000-0000-4000-8000-000000000001';

let answers: Answers;
let ended: boolean;
beforeEach(() => {
  session.token = 'fake-session';
  ended = false;
  as('patient');
  request.mockClear().mockImplementation(async (path: string) => {
    if (ended) return new Response(null, { status: 401 });
    const name = path.split('/').at(-1)!;
    if (!(name in answers)) throw new Error('Unexpected RPC ' + name);
    const value = answers[name]();
    return value instanceof Response ? value : Response.json(value);
  });
  service.mockReset().mockImplementation(async () => Response.json(caseId));
  cleanup.mockReset().mockResolvedValue(undefined);
});

function as(role: Role, more: Answers = {}) {
  answers = { clock_account: () => ({ role, demo: null }), ...more };
}

const site = 'https://reflow.test';
const get = (path: string) => new Request(site + path);
const post = (path: string, body: unknown) => new Request(site + path, {
  method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body),
  headers: { origin: site, 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' },
});
async function read(response: Response) {
  expect(response.status).toBe(200);
  return response.json();
}

test.each([
  ['health', () => health.GET()],
  ['health', () => health.POST(post('/api/app/health', { intakeId, answers: {}, fastAnyway: false, save: false }))],
  ['check-in', () => checkIn.POST(post('/api/app/check-in', { kind: 'acknowledge', id: requestId }))],
  ['console', () => review.GET(get('/api/app/console'))],
  ['console', () => review.POST(post('/api/app/console', { kind: 'edit', input: {} }))],
  ['reports', () => reports.GET()],
  ['reports', () => reports.POST(post('/api/app/reports', { version: versionId, doses: [] }))],
  ['access', () => access.GET()],
  ['access', () => access.POST(post('/api/app/access', { kind: 'reject', request: requestId }))],
])('%s asks for a sign-in without a session', async (_name, call) => {
  session.token = undefined;
  expect((await call()).status).toBe(401);
  expect(request).not.toHaveBeenCalled();
});

test.each([
  '/api/app/health', '/api/app/check-in', '/api/app/console', '/api/app/reports', '/api/app/access',
])('%s refuses a body it cannot read and another site', async (path) => {
  const route = { health, 'check-in': checkIn, console: review, reports, access }[path.split('/').at(-1)!]!;
  expect((await route.POST(post(path, '{'))).status).toBe(400);
  expect((await route.POST(post(path, {}))).status).toBe(400);
  const foreign = post(path, {});
  foreign.headers.set('sec-fetch-site', 'cross-site');
  expect((await route.POST(foreign)).status).toBe(403);
});

describe('health', () => {
  const selections = demoMedicines.medicines.map(({ id, productId }) => ({ id, productId, source: 'cache', strength: null, frequency: null }));
  const picked = { ...demoRisk.answers, 'red-flags': ['none'], pregnancy: 'no' } as Record<string, unknown>;
  delete picked.treatment;
  delete picked['fasting-hours'];
  const input = { intakeId, answers: picked, fastAnyway: false, save: false };
  const patient = () => as('patient', {
    patient_onboarding: () => ({
      accountId: patientId, patient: { id: patientId, sex: 'female', city: 'Doha', language: 'en', ageYears: 62, weightKg: 71, pharmacyId },
      pharmacies: [{ id: pharmacyId, name: 'Reflow Demo Pharmacy' }], consent: true, keepPhotos: false, photoConsentId: null, fake: true,
    }),
    patient_scan_intake: () => ({ id: intakeId, selections, submitted: false }),
  });
  const send = (body: unknown) => health.POST(post('/api/app/health', body));

  test('names the intake, assesses the answers and submits them', async () => {
    patient();
    expect(await read(await health.GET())).toEqual({
      kind: 'ready', intakeId, submitted: false, sex: 'female', pharmacyName: 'Reflow Demo Pharmacy',
    });
    expect(await read(await send(input))).toMatchObject({ kind: 'assessed', summary: { redFlags: [], fastAnyway: false } });
    expect(service).not.toHaveBeenCalled();
    expect(await read(await send({ ...input, save: true }))).toEqual({ kind: 'submitted', id: caseId });
  });

  test('says when the answers are wrong or belong to an older list', async () => {
    patient();
    expect(await read(await send({ ...input, answers: { ...picked, a1c: 'unknown-answer' } }))).toEqual({ kind: 'invalid' });
    expect(await read(await send({ ...input, intakeId: requestId }))).toEqual({ kind: 'stale' });
    service.mockResolvedValueOnce(new Response(null, { status: 409 }));
    expect(await read(await send({ ...input, save: true }))).toEqual({ kind: 'stale' });
  });

  test('gives a pharmacist no questions and saves nothing for them', async () => {
    as('pharmacist', { patient_onboarding: () => null, patient_scan_intake: () => null });
    expect(await read(await health.GET())).toEqual({ kind: 'profile' });
    expect(await read(await send({ ...input, save: true }))).toEqual({ kind: 'stale' });
    expect(service).not.toHaveBeenCalled();
  });

  test('asks for a sign-in when the session ended', async () => {
    patient();
    ended = true;
    expect((await health.GET()).status).toBe(401);
    expect((await send(input)).status).toBe(401);
  });
});

describe('check-in', () => {
  const entry = { id: requestId, symptoms: ['shaking'], reading: { value: 65, unit: 'mg/dL' }, brokeFast: true };
  const patient = () => as('patient', {
    patient_plan: () => ({ patientId, city: 'Doha', fake: true, approved: null,
      active: { id: versionId, version: 1, pharmacist: staff.name, lines: [] } }),
    acknowledge_daily_check_in: () => true,
  });
  const send = (body: unknown) => checkIn.POST(post('/api/app/check-in', body));

  test('saves a check-in with the alert it raises, and takes the acknowledgement', async () => {
    patient();
    service.mockResolvedValueOnce(Response.json(true));
    expect(await read(await send({ kind: 'save', entry }))).toEqual({ kind: 'saved' });
    expect(service).toHaveBeenCalledWith('/rest/v1/rpc/record_daily_check_in',
      expect.objectContaining({ owner_id: patientId, version_id: versionId, alert_type: 'breakFastOutOfRange' }));
    expect(await read(await send({ kind: 'acknowledge', id: requestId }))).toEqual({ kind: 'saved' });
  });

  test('fails for an empty check-in and for someone without a plan', async () => {
    patient();
    expect(await read(await send({ kind: 'save', entry: { ...entry, symptoms: [], reading: null, brokeFast: false } }))).toEqual({ kind: 'failed' });
    as('pharmacist', { patient_plan: () => null, acknowledge_daily_check_in: () => false });
    expect(await read(await send({ kind: 'save', entry }))).toEqual({ kind: 'failed' });
    expect(await read(await send({ kind: 'acknowledge', id: requestId }))).toEqual({ kind: 'failed' });
    expect(service).not.toHaveBeenCalled();
  });

  test('asks for a sign-in when the session ended', async () => {
    ended = true;
    expect((await send({ kind: 'save', entry })).status).toBe(401);
    expect((await send({ kind: 'acknowledge', id: requestId })).status).toBe(401);
  });
});

describe('console', () => {
  const reviewedAt = parseUtcTime(demoDay.date + 'T00:00:00Z');
  const unknown = { value: null, reason: 'Synthetic fixture' } as const;
  function demoCase() {
    const risk = riskScore(demoRisk.answers);
    const medicines: Medicine[] = demoMedicines.medicines.map((medicine) => ({
      id: parseMedicineId(medicine.id), productId: medicine.productId, activeIngredient: unknown,
      strength: medicine.strength, form: unknown, frequency: { timesPerDay: medicine.timesPerDay, source: 'patient-entered' },
      photo: unknown, matchConfidence: unknown,
    }));
    const confirmations = demoMedicines.medicines.map((medicine) => ({
      kind: 'confirmed' as const, medicineId: parseMedicineId(medicine.id), productId: medicine.productId, confirmedAt: reviewedAt,
    }));
    const draft = draftPlan({ fake: true }, medicines, fastingWindow('Doha', demoDay.date), { confirmations, risk, fastAnyway: true });
    const lines = draft.lines.map((line, index) => ({
      id: '72000000-0000-4000-8000-00000000001' + index, kind: line.kind, medicine_id: line.medicineId,
      slot: line.slot, timing: null, dose_quantity: line.dose?.quantity ?? null, dose_unit: line.dose?.unit ?? null,
      labels: line.labels, rule_id: line.kind === 'unscheduled' ? null : line.rule.ruleId,
      rule_version: line.kind === 'unscheduled' ? null : String(line.rule.ruleVersion),
      reason: line.kind === 'scheduled' ? null : line.reason, warning_template_ids: [],
      frequency_source: line.kind === 'scheduled' ? line.frequencySource : null,
      signed_by: null, signed_by_name: null, signed_at: null, prescriber_name: null, prescriber_recorded_by: null,
      prescriber_recorded_by_name: null, prescriber_recorded_at: null,
      requires_prescriber: line.labels?.includes('prescriber') ?? false,
    }));
    return {
      id: caseId, patientId, patientName: demoMedicines.patient, fake: true, city: 'Doha',
      category: risk.category, score: risk.score, riskReason: null, intake: { redFlags: [], windowDate: demoDay.date, fastAnyway: true },
      profile: { age: 62, weightKg: 71, sex: 'male', submittedAt: '2027-02-10T09:00:00Z' },
      photoCleanup: false, selections: [], factors: risk.factors,
      version: { id: versionId, status: 'draft', fasting: draft.fasting, lines, edits: [], pharmacist_name: null, licence_number: null },
      medicines: demoMedicines.medicines.map((medicine) => ({
        id: medicine.id, product_id: medicine.productId, active_ingredient: null, form: null,
        strength: typeof medicine.strength === 'string' ? medicine.strength : 'Synthetic fixture',
        times_per_day: medicine.timesPerDay, frequency_source: 'patient-entered', photo_path: 'fake/' + medicine.id + '.jpg',
        match_confidence: null, missing_reasons: {}, confirmation: { product_id: medicine.productId, confirmed_at: reviewedAt, reason: null },
      })),
    };
  }
  const queue = [{ id: caseId, name: demoMedicines.patient, fake: true, category: 'high', score: 7, redFlags: [],
    unconfirmed: false, status: 'draft', submittedAt: '2027-02-10T09:00:00Z', medicineCount: 4, newerCase: false }];
  const pharmacist = () => as('pharmacist', {
    console_review_queue: () => ({ staff, queue }), console_review_case: demoCase, console_current_medicines: () => [],
  });
  const open = () => review.GET(get('/api/app/console?case=' + caseId));
  const send = (kind: string, input: object) => review.POST(post('/api/app/console', { kind, input }));
  const target = async () => {
    const state = await read(await open());
    return { caseId, versionId, actor: staff.id, revision: state.detail.revision as string };
  };

  test('lists the queue and opens a case with what the website works out from it', async () => {
    pharmacist();
    expect(await read(await review.GET(get('/api/app/console')))).toEqual({ kind: 'ready', staff, queue, detail: null });
    const { detail } = await read(await open());
    const lines = detail.medicines.flatMap(({ lines }: { lines: { kind: string; needsTime: boolean; canSign: boolean }[] }) => lines);
    expect(lines.find(({ kind }: { kind: string }) => kind === 'waiting-for-prescriber')).toMatchObject({ needsTime: true, canSign: true });
    expect(lines.find(({ kind }: { kind: string }) => kind === 'scheduled')).toMatchObject({ needsTime: false });
    expect(detail.medicines.map(({ progress }: { progress: string }) => progress)).toContain('todo');
    expect(detail).toMatchObject({ approvable: false, leftOut: [] });
  });

  test('saves a change, and refuses bad input and an old revision', async () => {
    pharmacist();
    const edit = { ...await target(), kind: 'sign-fasting' };
    service.mockResolvedValueOnce(Response.json(versionId));
    expect(await read(await send('edit', edit))).toEqual({ kind: 'saved' });
    expect(await read(await send('edit', { ...edit, revision: 'old' }))).toEqual({ kind: 'changed' });
    expect(await read(await send('approve', { ...await target(), leftOut: [] }))).toMatchObject({ kind: 'blocked' });
    expect(await read(await send('red-flags', {}))).toEqual({ kind: 'blocked' });
    expect((await review.GET(get('/api/app/console?case=nothing'))).status).toBe(400);
  });

  test('keeps a patient and another pharmacist out', async () => {
    pharmacist();
    const edit = { ...await target(), kind: 'sign-fasting' };
    expect(await read(await send('edit', { ...edit, actor: patientId }))).toEqual({ kind: 'signed-out' });
    as('patient', { console_review_queue: () => null, console_review_case: () => null, console_current_medicines: () => null });
    expect(await read(await open())).toEqual({ kind: 'forbidden' });
    expect(await read(await send('edit', edit))).toEqual({ kind: 'signed-out' });
    expect(service).not.toHaveBeenCalled();
  });

  test('asks for a sign-in when the session ended', async () => {
    pharmacist();
    const edit = { ...await target(), kind: 'sign-fasting' };
    ended = true;
    expect((await open()).status).toBe(401);
    expect((await send('edit', edit)).status).toBe(401);
  });

  test('asks for a sign-in when only the current medicines say the session ended', async () => {
    pharmacist();
    answers.console_current_medicines = () => new Response(null, { status: 401 });
    expect((await open()).status).toBe(401);
  });
});

describe('reports', () => {
  const medicine = { id: medicineId, productId: 'gliclazide-mr', name: 'Gliclazide', frequency: 1, unit: 'tablet', requiresPrescriber: false, draftRule: false };
  const list = () => ({
    metrics: { approvedPlans: 1, averageReviewMinutes: 12.5, handledAlerts: 0 },
    patients: [{ id: patientId, name: 'Abu Khalid', firstDay: '2027-02-08', lastDay: '2027-03-09', fake: true,
      summary: { taken: 52, notTaken: 3, alerts: 1 }, versionId, medicines: [medicine] }],
  });
  const pharmacist = () => as('pharmacist', { ramadan_reports: list, approve_normal_schedule: () => versionId });
  const dose = { medicineId, localTime: '08:00', quantity: 1, prescriber: null };
  const send = (doses: unknown[], version = versionId) => reports.POST(post('/api/app/reports', { version, doses }));

  test('lists the summaries and approves the normal times', async () => {
    pharmacist();
    expect(await read(await reports.GET())).toMatchObject({ kind: 'ready', patients: [{ medicines: [{ wholeDoses: true }] }] });
    expect(await read(await send([dose]))).toEqual({ kind: 'approved' });
  });

  test('takes no half of a tablet that must not be split, whatever the app says', async () => {
    pharmacist();
    expect(await read(await send([{ ...dose, quantity: 0.5, wholeDoses: false }]))).toEqual({ kind: 'invalid' });
    expect(await read(await send([{ ...dose, localTime: '8' }]))).toEqual({ kind: 'invalid' });
    expect(request).not.toHaveBeenCalledWith('/rest/v1/rpc/approve_normal_schedule', expect.anything(), expect.anything());
  });

  test('says when the plan changed or waits for a red flag', async () => {
    pharmacist();
    answers.approve_normal_schedule = () => Response.json({ code: '55000' }, { status: 400 });
    expect(await read(await send([dose], requestId))).toEqual({ kind: 'changed' });
    answers.approve_normal_schedule = () => Response.json({ code: '55000', hint: 'review-required' }, { status: 400 });
    expect(await read(await send([dose]))).toEqual({ kind: 'held' });
  });

  test('keeps a patient out and asks for a sign-in when the session ended', async () => {
    as('patient', { ramadan_reports: () => null });
    expect(await read(await reports.GET())).toEqual({ kind: 'forbidden' });
    expect(await read(await send([dose]))).toEqual({ kind: 'error' });
    ended = true;
    expect((await reports.GET()).status).toBe(401);
    expect((await send([dose])).status).toBe(401);
  });
});

describe('access', () => {
  const requests = [{ id: requestId, name: 'Sara', email: 'sara@example.com', workplace: 'Clinic', licence: 'QA-1', requestedAt: '2026-12-20T08:00:00+00:00' }];
  const pharmacies = [{ id: pharmacyId, name: 'Main pharmacy', phone: null }];
  const admin = () => as('admin', {
    admin_pharmacist_requests: () => requests, admin_pharmacies: () => pharmacies, approve_pharmacist: () => true, set_pharmacy_phone: () => true,
  });
  const send = (body: object) => access.POST(post('/api/app/access', body));

  test('lists the requests and saves each change', async () => {
    admin();
    expect(await read(await access.GET())).toEqual({ kind: 'ready', requests, pharmacies });
    expect(await read(await send({ kind: 'approve', request: requestId, pharmacy: pharmacyId }))).toEqual({ kind: 'saved' });
    service.mockResolvedValueOnce(Response.json({}));
    expect(await read(await send({ kind: 'reject', request: requestId }))).toEqual({ kind: 'saved' });
    expect(await read(await send({ kind: 'phone', pharmacy: pharmacyId, phone: '+٩٧٤ 4400-0000' }))).toEqual({ kind: 'saved' });
    expect(request).toHaveBeenCalledWith('/rest/v1/rpc/set_pharmacy_phone', { pharmacy: pharmacyId, new_phone: '+97444000000' }, 'fake-session');
  });

  test('refuses bad input, and gives nobody but an admin a list or a change', async () => {
    admin();
    expect(await read(await send({ kind: 'phone', pharmacy: pharmacyId, phone: 'call me' }))).toEqual({ kind: 'invalid' });
    expect(await read(await send({ kind: 'approve', request: requestId }))).toEqual({ kind: 'invalid' });
    as('pharmacist', { admin_pharmacist_requests: () => null, admin_pharmacies: () => null, approve_pharmacist: () => false });
    expect(await read(await access.GET())).toEqual({ kind: 'forbidden' });
    expect(await read(await send({ kind: 'approve', request: requestId, pharmacy: pharmacyId }))).toEqual({ kind: 'unavailable' });
    expect(await read(await send({ kind: 'reject', request: requestId }))).toEqual({ kind: 'unavailable' });
    expect(service).not.toHaveBeenCalled();
  });

  test('asks for a sign-in when the session ended', async () => {
    admin();
    ended = true;
    expect((await access.GET()).status).toBe(401);
    expect((await send({ kind: 'approve', request: requestId, pharmacy: pharmacyId })).status).toBe(401);
  });
});
