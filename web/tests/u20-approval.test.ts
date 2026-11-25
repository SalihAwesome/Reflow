import { beforeEach, expect, test, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import demoMedicines from '../../supabase/seed/fake-abu-khalid-medicines.json';
import demoRisk from '../../supabase/seed/fake-risk-answers.json';
import { demoDay } from '../lib/clock/handlers';
import { parseMedicineId, parseUtcTime } from '../lib/contracts';
import type { FastAnywaySafety, Medicine } from '../lib/contracts/model';
import { draftPlan, fastingWindow, riskScore } from '../lib/engine';
import { caseResponse, type DbCase, type DbLine } from '../lib/console-review/model';
import { commitApproval, loadConsole, saveReview, startRedFlagDraft } from '../lib/console-review/server';
import { LineActions } from '../components/console-review/forms';

const { request, service, cleanup } = vi.hoisted(() => ({ request: vi.fn(), service: vi.fn(), cleanup: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('../lib/supabase/session', () => ({
  readSupabaseAccessToken: async () => 'fake-session', requestSupabase: request, requestSupabaseAsService: service,
}));
vi.mock('../lib/storage/box-photos', () => ({ deleteUnkeptPhotos: cleanup }));

const staff = { id: 'd0000000-0000-4000-8000-000000000002', name: 'Demo Pharmacist', licence: 'demo-licence' };
const patientId = 'd0000000-0000-4000-8000-000000000004';
const caseId = '72000000-0000-4000-8000-000000000001';
const versionId = '72000000-0000-4000-8000-000000000002';
const reviewedAt = parseUtcTime(demoDay.date + 'T00:00:00Z');
const signOff = { pharmacistId: staff.id, pharmacistName: staff.name, signedAt: reviewedAt };
const unknown = { value: null, reason: 'Synthetic fixture' } as const;

function demoCase(): DbCase {
  const risk = riskScore(demoRisk.answers);
  const medicines: Medicine[] = demoMedicines.medicines.map((medicine) => ({
    id: parseMedicineId(medicine.id), productId: medicine.productId, activeIngredient: unknown,
    strength: medicine.strength, form: unknown, frequency: { timesPerDay: medicine.timesPerDay, source: 'patient-entered' },
    photo: unknown, matchConfidence: unknown, tagId: unknown,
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
    signed_by: line.kind === 'scheduled' ? staff.id : null, signed_by_name: line.kind === 'scheduled' ? staff.name : null,
    signed_at: line.kind === 'scheduled' ? reviewedAt : null, prescriber_name: null, prescriber_recorded_by: null,
    prescriber_recorded_by_name: null, prescriber_recorded_at: null,
    requires_prescriber: line.labels?.includes('prescriber') ?? false,
  }));
  return caseResponse.parse({
    id: caseId, patientId, patientName: demoMedicines.patient, fake: demoMedicines.fake, city: 'Doha',
    category: risk.category, score: risk.score, riskReason: null, intake: { redFlags: [], windowDate: demoDay.date, fastAnyway: true },
    photoCleanup: false, selections: [], factors: risk.factors,
    version: { id: versionId, status: 'draft', fasting: { ...draft.fasting, signOff }, lines, edits: [], pharmacist_name: null, licence_number: null },
    medicines: demoMedicines.medicines.map((medicine) => ({
      id: medicine.id, product_id: medicine.productId, active_ingredient: null, form: null,
      strength: typeof medicine.strength === 'string' ? medicine.strength : 'Synthetic fixture',
      times_per_day: medicine.timesPerDay, frequency_source: 'patient-entered', photo_path: 'fake/' + medicine.id + '.jpg',
      match_confidence: null, missing_reasons: {}, confirmation: { product_id: medicine.productId, confirmed_at: reviewedAt, reason: null },
    })),
  });
}

let current: DbCase;
beforeEach(() => {
  current = demoCase();
  cleanup.mockReset().mockResolvedValue(undefined);
  request.mockReset().mockImplementation(async (path: string) => Response.json(path.endsWith('console_review_case')
    ? current : { staff, queue: [] }));
  service.mockReset().mockImplementation(async (path: string, body: {
    line_id: string; changes: Partial<DbLine> & { note?: string }; pharmacist_name: string; licence_number: string;
    fast_anyway_safety?: FastAnywaySafety;
  }) => {
    const version = current.version!;
    if (path.endsWith('edit_console_plan_line')) {
      if (body.fast_anyway_safety && version.fasting.kind === 'not-advised') {
        version.fasting.fastAnyway = { ...body.fast_anyway_safety, bandModes: [...body.fast_anyway_safety.bandModes] };
      }
      const line = version.lines.find(({ id }) => id === body.line_id)!;
      const prior = { ...line };
      Object.assign(line, body.changes);
      if (line.kind === 'scheduled' && line.prescriber_name) Object.assign(line, {
        signed_by: staff.id, signed_by_name: staff.name, signed_at: reviewedAt,
        prescriber_recorded_by: staff.id, prescriber_recorded_by_name: staff.name, prescriber_recorded_at: reviewedAt,
      });
      version.edits.push({ id: line.id, plan_line_id: line.id, previous_value: prior, new_value: { ...line },
        edited_at: reviewedAt, note: body.changes.note ?? null });
    } else {
      version.status = 'approved';
      version.pharmacist_name = body.pharmacist_name;
      version.licence_number = body.licence_number;
    }
    return Response.json(versionId);
  });
});

test('an unresolved prescriber line starts with no selected time', async () => {
  const levodopa = (await detail()).lines.find(({ medicine_id }) => medicine_id === lineFor('levodopa').medicine_id)!;
  const html = renderToStaticMarkup(createElement(LineActions, { lang: 'en', line: levodopa, target: await target() }));
  expect(html).toMatch(/<select[^>]+required[^>]*><option value="" disabled="" selected="">Choose a time<\/option>/);
  const attempt = { ...await target(), kind: 'schedule', lineId: levodopa.id,
    schedule: { slot: '', clock: null, beforeMealMinutes: null, dose: 1, unit: 'prescribed-dose', prescriber: 'Demo Prescriber' } };
  expect((await saveReview(attempt)).kind).toBe('blocked');
  expect(service).not.toHaveBeenCalled();
});

test('resolving a provisional insulin line updates monitoring before approval', async () => {
  const version = current.version!;
  const insulin = lineFor('insulin-glargine');
  const medicine = current.medicines.find(({ id }) => id === insulin.medicine_id)!;
  current.medicines = [medicine];
  version.lines = [insulin];
  const provisional = draftPlan(current, [{ id: medicine.id, productId: 'insulin-glargine', activeIngredient: unknown,
    strength: unknown, form: unknown, frequency: unknown, photo: unknown, matchConfidence: unknown, tagId: unknown }],
  fastingWindow('Doha', demoDay.date), { confirmations: [], risk: riskScore(demoRisk.answers), fastAnyway: true });
  if (provisional.fasting.kind !== 'not-advised' || !provisional.fasting.fastAnyway) throw new Error('Missing demo safety settings');
  expect(provisional.lines).toMatchObject([{ kind: 'unscheduled', reason: 'not-confirmed' }]);
  expect(provisional.fasting.fastAnyway.bandModes).not.toContain('lowSugarWarning');
  version.fasting = { ...provisional.fasting, signOff,
    fastAnyway: { ...provisional.fasting.fastAnyway, bandModes: [...provisional.fasting.fastAnyway.bandModes] } };
  Object.assign(insulin, { kind: 'unscheduled', labels: null, rule_id: null, rule_version: null, reason: 'not-confirmed' });
  expect((await detail()).issues).toContainEqual(expect.objectContaining({ code: 'band-modes-mismatch', severity: 'block' }));
  expect((await commitApproval(await target())).kind).toBe('blocked');
  expect((await saveReview({ ...await target(), kind: 'schedule', lineId: insulin.id, schedule: {
    slot: 'iftar', clock: null, beforeMealMinutes: null, dose: 1 / 2, unit: 'prescribed-dose', prescriber: 'Demo Prescriber',
  } })).kind).toBe('saved');
  expect((await commitApproval(await target())).kind).toBe('approved');
  expect(version.fasting).toMatchObject({ fastAnyway: { bandModes: expect.arrayContaining(['lowSugarWarning']) } });
});

test('a newer unreviewed red-flag case disables approval of an otherwise clean draft', async () => {
  const levodopa = lineFor('levodopa');
  const insulin = lineFor('insulin-glargine');
  const schedule = { slot: 'iftar', clock: null, beforeMealMinutes: null, unit: 'prescribed-dose', prescriber: 'Demo Prescriber' };
  await saveReview({ ...await target(), kind: 'schedule', lineId: insulin.id, schedule: { ...schedule, dose: 1 / 2 } });
  await saveReview({ ...await target(), kind: 'schedule', lineId: levodopa.id, schedule: { ...schedule, dose: 1 } });
  expect((await detail()).approvable).toBe(true);
  current.newerRedFlagCase = '72000000-0000-4000-8000-000000000003';
  expect(await detail()).toMatchObject({ approvable: false, newerRedFlagCase: current.newerRedFlagCase });
  expect((await commitApproval(await target())).kind).toBe('blocked');
});

test('starting a red-flag draft sends the engine draft for the pharmacist record', async () => {
  current.version = null;
  current.category = 'low';
  current.score = 0;
  current.intake.redFlags = ['hypoglycemia'];
  current.intake.fastAnyway = false;
  expect(await detail()).toMatchObject({ canStartRedFlagDraft: true, redFlagReview: null, version: null, approvable: false });
  const { revision } = await detail();
  expect((await commitApproval({ caseId, versionId, actor: staff.id, revision })).kind).toBe('changed');
  expect(service).not.toHaveBeenCalled();
  service.mockResolvedValueOnce(Response.json(versionId));
  expect((await startRedFlagDraft({ caseId, actor: staff.id, revision })).kind).toBe('saved');
  expect(service).toHaveBeenCalledWith('/rest/v1/rpc/start_red_flag_draft', expect.objectContaining({
    console_actor: staff.id, case_id: caseId, draft: {
      status: 'draft', fake: true, lines: expect.arrayContaining([expect.objectContaining({ kind: 'waiting-for-prescriber' })]),
      fasting: expect.objectContaining({ kind: 'not-advised', risk: 'low', score: 0, fastAnyway: null, signOff: null }),
    },
  }));
});

async function detail() {
  const state = await loadConsole(caseId);
  if (state.kind !== 'ready' || !state.detail) throw new Error('Missing fake case');
  return state.detail;
}
async function target() {
  return { caseId, versionId, actor: staff.id, revision: (await detail()).revision };
}
function lineFor(productId: string) {
  const medicine = current.medicines.find(({ product_id }) => product_id === productId)!;
  return current.version!.lines.find(({ medicine_id }) => medicine_id === medicine.id)!;
}

test('checks the full demo plan, records both prescriber decisions and calls photo cleanup after approval', async () => {
  const insulin = lineFor('insulin-glargine');
  const levodopa = lineFor('levodopa');
  const schedule = { slot: 'iftar', clock: null, beforeMealMinutes: null, unit: 'prescribed-dose', prescriber: 'Demo Prescriber' };
  const edited = await saveReview({ ...await target(), kind: 'schedule', lineId: insulin.id, schedule: { ...schedule, dose: 1 / 2 } });
  expect(edited.kind).toBe('saved');
  expect((await saveReview({ ...await target(), kind: 'send', lineId: levodopa.id })).kind).toBe('saved');
  expect((await detail()).approvable).toBe(false);
  expect((await commitApproval(await target())).kind).toBe('blocked');
  expect(cleanup).not.toHaveBeenCalled();
  expect((await saveReview({ ...await target(), kind: 'schedule', lineId: levodopa.id, schedule: { ...schedule, dose: 1 } })).kind).toBe('saved');
  const ready = await detail();
  expect(ready.issues.filter(({ severity }) => severity === 'block')).toEqual([]);
  expect(ready.approvable).toBe(true);
  expect((await commitApproval(await target())).kind).toBe('approved');
  const approved = await detail();
  expect(approved.version).toEqual({ id: versionId, status: 'approved', pharmacist_name: staff.name, licence_number: staff.licence });
  expect(approved.edits).toHaveLength(3);
  expect(approved.edits[0]).toMatchObject({ previous_value: { dose_quantity: null }, new_value: { dose_quantity: 1 / 2 } });
  expect(cleanup).toHaveBeenCalledWith(versionId);
});

test('a non-fake patient cannot approve an unsigned rule', async () => {
  current.fake = false;
  const caseTarget = await target();
  expect((await detail()).issues).toContainEqual(expect.objectContaining({ code: 'unsigned-rule', severity: 'block' }));
  expect((await commitApproval(caseTarget)).kind).toBe('blocked');
  expect(service).not.toHaveBeenCalled();
});

test('an unconfirmed product stays blocked and a confirmed product can supply missing medicine fields', async () => {
  const line = lineFor('insulin-glargine');
  const medicine = current.medicines.find(({ id }) => id === line.medicine_id)!;
  const confirmation = medicine.confirmation;
  medicine.confirmation = null;
  medicine.strength = null;
  const schedule = { slot: 'iftar', clock: null, beforeMealMinutes: null, dose: 1 / 2,
    unit: 'prescribed-dose', prescriber: 'Demo Prescriber', strength: 'Synthetic fixture' };
  const attempt = { kind: 'schedule', lineId: line.id, schedule };
  expect((await saveReview({ ...await target(), ...attempt })).kind).toBe('blocked');
  expect(service).not.toHaveBeenCalled();
  medicine.confirmation = confirmation;
  expect((await saveReview({ ...await target(), ...attempt })).kind).toBe('saved');
  expect(service).toHaveBeenCalledWith('/rest/v1/rpc/edit_console_plan_line', expect.objectContaining({
    medicine_fields: { strength: 'Synthetic fixture', frequency: medicine.times_per_day },
  }));
});

test('an additional dose starts with no selected slot or fixed time', async () => {
  const selected = (await detail()).lines.find((line) => line.kind === 'scheduled')!;
  selected.canAddDose = true;
  const html = renderToStaticMarkup(createElement(LineActions, { lang: 'en', line: selected, target: await target() }));
  const added = html.slice(html.indexOf('Add another dose'));
  expect(added).toMatch(/<option value="" disabled="" selected="">Choose a time<\/option>/);
  expect(added).not.toMatch(/<option value="iftar" selected/);
});
