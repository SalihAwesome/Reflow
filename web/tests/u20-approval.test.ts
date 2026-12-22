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
import { findingLabel } from '../components/console-review/copy';
import { DoseForm } from '../components/console-review/forms';

const { request, service, cleanup } = vi.hoisted(() => ({ request: vi.fn(), service: vi.fn(), cleanup: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('../lib/supabase/session', () => ({
  readSupabaseAccessToken: async () => 'fake-session', requestSupabase: request, requestSupabaseAsService: service,
}));
vi.mock('../lib/console-review/actions', () => ({}));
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
let taking: { productId: string; name: string; strength: null; timesPerDay: null }[];
beforeEach(() => {
  current = demoCase();
  taking = [];
  cleanup.mockReset().mockResolvedValue(undefined);
  request.mockReset().mockImplementation(async (path: string) => Response.json(path.endsWith('console_review_case')
    ? current : path.endsWith('console_current_medicines') ? taking : { staff, queue: [] }));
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
    } else if (path.endsWith('approve_plan_version')) {
      version.status = 'approved';
      version.pharmacist_name = body.pharmacist_name;
      version.licence_number = body.licence_number;
    }
    return Response.json(versionId);
  });
});

test('names the current medicines that a new plan leaves out', async () => {
  const sent = current.medicines[0].product_id!;
  taking = [sent, 'not-in-this-request'].map((productId) => ({ productId, name: 'Now ' + productId, strength: null, timesPerDay: null }));
  const state = await loadConsole(caseId);
  expect(state.kind === 'ready' && state.detail?.leftOut).toEqual(['Now not-in-this-request']);
});

test('approval stops when the medicines it would end are not the ones the pharmacist checked', async () => {
  const schedule = { slot: 'iftar', clock: null, beforeMealMinutes: null, unit: 'prescribed-dose', prescriber: 'Demo Prescriber' };
  await saveReview({ ...await target(), kind: 'schedule', lineId: lineFor('insulin-glargine').id, schedule: { ...schedule, dose: 1 / 2 } });
  await saveReview({ ...await target(), kind: 'schedule', lineId: lineFor('levodopa').id, schedule: { ...schedule, dose: 1 } });
  service.mockClear();
  taking = [{ productId: 'warfarin', name: 'Warfarin 5 mg', strength: null, timesPerDay: null }];
  expect(await approve()).toEqual({ kind: 'changed' });
  expect(service).not.toHaveBeenCalled();
  expect(await approve(['Warfarin 5 mg'])).toEqual({ kind: 'approved' });
});

test('a case stays closed when the current medicines cannot be read', async () => {
  const answer = request.getMockImplementation()!;
  request.mockImplementation(async (path: string) => path.endsWith('console_current_medicines') ? new Response(null, { status: 404 }) : answer(path));
  expect(await loadConsole(caseId)).toEqual({ kind: 'unavailable' });
});

test('an unresolved prescriber line starts with no selected time', async () => {
  const levodopa = lineFor('levodopa');
  const medicine = (await detail()).medicines.find(({ id }) => id === levodopa.medicine_id)!;
  const html = renderToStaticMarkup(createElement(DoseForm, { lang: 'en', line: medicine.lines[0], medicine, target: await target() }));
  expect(html).toContain('value="iftar"');
  expect(html).not.toContain('checked=""');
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
    strength: unknown, form: unknown, frequency: unknown, photo: unknown, matchConfidence: unknown }],
  fastingWindow('Doha', demoDay.date), { confirmations: [], risk: riskScore(demoRisk.answers), fastAnyway: true });
  if (provisional.fasting.kind !== 'not-advised' || !provisional.fasting.fastAnyway) throw new Error('Missing demo safety settings');
  expect(provisional.lines).toMatchObject([{ kind: 'unscheduled', reason: 'not-confirmed' }]);
  expect(provisional.fasting.fastAnyway.bandModes).not.toContain('lowSugarWarning');
  version.fasting = { ...provisional.fasting, signOff,
    fastAnyway: { ...provisional.fasting.fastAnyway, bandModes: [...provisional.fasting.fastAnyway.bandModes] } };
  Object.assign(insulin, { kind: 'unscheduled', labels: null, rule_id: null, rule_version: null, reason: 'not-confirmed' });
  expect((await detail()).blockers).toContainEqual(expect.objectContaining({ code: 'band-modes-mismatch', remedy: 'fasting' }));
  expect((await approve()).kind).toBe('blocked');
  expect((await saveReview({ ...await target(), kind: 'schedule', lineId: insulin.id, schedule: {
    slot: 'iftar', clock: null, beforeMealMinutes: null, dose: 1 / 2, unit: 'prescribed-dose', prescriber: 'Demo Prescriber',
  } })).kind).toBe('saved');
  expect((await approve()).kind).toBe('approved');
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
  expect((await approve()).kind).toBe('blocked');
});

test('starting a red-flag draft sends the engine draft for the pharmacist record', async () => {
  current.version = null;
  current.category = 'low';
  current.score = 0;
  current.intake.redFlags = ['hypoglycemia'];
  current.intake.fastAnyway = false;
  expect(await detail()).toMatchObject({ canStartRedFlagDraft: true, redFlagReview: null, version: null, approvable: false });
  const { revision } = await detail();
  expect((await commitApproval({ caseId, versionId, actor: staff.id, revision, leftOut: [] })).kind).toBe('changed');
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

test('red flags can be reviewed when Reflow has no prayer times for a plan', async () => {
  Object.assign(current, { version: null, fake: false });
  current.intake = { redFlags: ['hypoglycemia'], fastAnyway: false };
  const before = await detail();
  expect(before).toMatchObject({ canStartRedFlagDraft: false, laterCase: null });
  service.mockResolvedValueOnce(Response.json(caseId));
  expect((await startRedFlagDraft({ caseId, actor: staff.id, revision: before.revision })).kind).toBe('saved');
  expect(service).toHaveBeenCalledWith('/rest/v1/rpc/start_red_flag_draft', expect.objectContaining({ case_id: caseId, draft: null, draft_rules: null }));
});

async function detail() {
  const state = await loadConsole(caseId);
  if (state.kind !== 'ready' || !state.detail) throw new Error('Missing fake case');
  return state.detail;
}
async function target() {
  return { caseId, versionId, actor: staff.id, revision: (await detail()).revision };
}
const approve = async (leftOut: string[] = []) => commitApproval({ ...await target(), leftOut });
function lineFor(productId: string) {
  const medicine = current.medicines.find(({ product_id }) => product_id === productId)!;
  return current.version!.lines.find(({ medicine_id }) => medicine_id === medicine.id)!;
}

function linesFor(productId: string) {
  const medicine = current.medicines.find(({ product_id }) => product_id === productId)!;
  return current.version!.lines.filter(({ medicine_id }) => medicine_id === medicine.id);
}

test('checks the full demo plan, records both prescriber decisions and calls photo cleanup after approval', async () => {
  const insulin = lineFor('insulin-glargine');
  const levodopa = lineFor('levodopa');
  const schedule = { slot: 'iftar', clock: null, beforeMealMinutes: null, unit: 'prescribed-dose', prescriber: 'Demo Prescriber' };
  const edited = await saveReview({ ...await target(), kind: 'schedule', lineId: insulin.id, schedule: { ...schedule, dose: 1 / 2 } });
  expect(edited.kind).toBe('saved');
  expect((await saveReview({ ...await target(), kind: 'send', lineId: levodopa.id })).kind).toBe('saved');
  expect((await detail()).approvable).toBe(false);
  expect((await approve()).kind).toBe('blocked');
  expect(cleanup).not.toHaveBeenCalled();
  expect((await saveReview({ ...await target(), kind: 'schedule', lineId: levodopa.id, schedule: { ...schedule, dose: 1 } })).kind).toBe('saved');
  const ready = await detail();
  expect(allBlockers(ready)).toEqual([]);
  expect(ready.approvable).toBe(true);
  expect((await approve()).kind).toBe('approved');
  const approved = await detail();
  expect(approved.version).toEqual({ id: versionId, status: 'approved', pharmacist_name: staff.name, licence_number: staff.licence });
  expect(approved.edits).toHaveLength(3);
  expect(approved.edits[0]).toMatchObject({ previous_value: { dose_quantity: null }, new_value: { dose_quantity: 1 / 2 } });
  expect(cleanup).toHaveBeenCalledWith(versionId);
});

test('a non-fake patient cannot approve an unsigned rule', async () => {
  current.fake = false;
  const caseTarget = await target();
  expect(allBlockers(await detail())).toContainEqual(expect.objectContaining({ code: 'unsigned-rule' }));
  expect((await commitApproval({ ...caseTarget, leftOut: [] })).kind).toBe('blocked');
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

const allBlockers = (review: Awaited<ReturnType<typeof detail>>) =>
  [...review.blockers, ...review.medicines.flatMap(({ blockers }) => blockers)];
const medicineOf = async (productId: string) => (await detail()).medicines.find((medicine) => medicine.productId === productId)!;

test('an added dose starts with no time and fills only what is left of the prescription', async () => {
  const [line, ...others] = linesFor('metformin');
  for (const other of others) current.version!.lines.splice(current.version!.lines.indexOf(other), 1);
  const rowFor = current.medicines.find(({ id }) => id === line.medicine_id)!;
  rowFor.times_per_day = 3;
  line.dose_quantity = 1;
  const medicine = await medicineOf('metformin');
  expect(medicine.lines[0].remainingDoses).toBe(2);
  const html = renderToStaticMarkup(createElement(DoseForm, {
    lang: 'en', line: medicine.lines[0], medicine, target: await target(), additional: true,
  }));
  expect(html).not.toContain('checked=""');
  expect(html).toContain('max="2"');
  const add = async (dose: number) => saveReview({ ...await target(), kind: 'schedule', lineId: line.id, schedule: {
    slot: 'suhoor', clock: null, beforeMealMinutes: null, dose, unit: 'prescribed-dose', prescriber: null, additional: true,
  } });
  expect((await add(3)).kind).toBe('blocked');
  expect((await add(2)).kind).toBe('saved');
});

// Two hosted drafts hold this exact line. The old form offered minutes before suhoor for every medicine.
test('one save repairs a metformin dose that was stored with minutes before suhoor', async () => {
  const stuck = linesFor('metformin').find(({ slot }) => slot === 'suhoor')!;
  stuck.timing = { kind: 'before-meal', minutes: 6 };
  const broken = await medicineOf('metformin');
  expect(broken.blockers).toContainEqual({ code: 'timing-not-in-rule', medicineIds: [broken.id], remedy: 'timing' });
  expect(broken.lines[0].timings.some(({ beforeMeal }) => beforeMeal)).toBe(false);
  const schedule = { slot: 'suhoor', clock: null, beforeMealMinutes: 6, dose: 1, unit: 'prescribed-dose', prescriber: null };
  expect((await saveReview({ ...await target(), kind: 'schedule', lineId: stuck.id, schedule })).kind).toBe('blocked');
  expect((await saveReview({ ...await target(), kind: 'schedule', lineId: stuck.id,
    schedule: { ...schedule, beforeMealMinutes: null } })).kind).toBe('saved');
  expect(stuck.timing).toBeNull();
  expect((await medicineOf('metformin')).blockers).toEqual([]);
});

test('a dose moved to an unusual time gives its medicine one notice', async () => {
  linesFor('metformin').find(({ slot }) => slot === 'iftar')!.slot = 'night';
  const { id, warnings } = await medicineOf('metformin');
  expect(warnings.filter(({ code }) => code === 'slot-not-in-rule')).toEqual([{ code: 'slot-not-in-rule', medicineIds: [id], remedy: 'sign' }]);
});

test('every blocked approval names its reasons', async () => {
  const changes: (() => void)[] = [
    () => {},
    () => { current.medicines[0].confirmation = null; },
    () => { current.medicines[0].strength = null; },
    () => { current.medicines[0].times_per_day = null; current.medicines[0].frequency_source = null; },
    () => { current.superseded = true; },
    () => { current.fake = false; current.intake.windowDate = null; },
    () => { current.intake.redFlags = ['pregnancy']; },
    () => { current.version!.lines = []; },
    () => { current.version!.lines.forEach((line) => { if (line.dose_unit) line.dose_unit = 'tablet'; }); },
    () => { current.version!.lines[0].rule_version = null; },
  ];
  for (const change of changes) {
    current = demoCase();
    change();
    const review = await detail();
    expect(review.approvable).toBe(false);
    expect(allBlockers(review).length).toBeGreaterThan(0);
    for (const { code } of allBlockers(review)) {
      expect(findingLabel(code, 'en')).toBeTruthy();
      expect(findingLabel(code, 'ar')).toMatch(/[\u0600-\u06ff]/);
    }
  }
});

test('one signature covers the routine doses of one medicine and records a missing strength', async () => {
  const doses = linesFor('metformin');
  expect(doses.length).toBeGreaterThan(1);
  for (const dose of doses) Object.assign(dose, { signed_by: null, signed_by_name: null, signed_at: null });
  const row = current.medicines.find(({ id }) => id === doses[0].medicine_id)!;
  row.strength = null;
  const lineIds = doses.map(({ id }) => id);
  expect((await medicineOf('metformin')).signTogether).toEqual(lineIds);
  expect((await saveReview({ ...await target(), kind: 'sign', lineIds })).kind).toBe('blocked');
  expect((await saveReview({ ...await target(), kind: 'sign', lineIds, strength: '500 mg' })).kind).toBe('saved');
  expect(service).toHaveBeenLastCalledWith('/rest/v1/rpc/sign_console_plan_lines',
    expect.objectContaining({ line_ids: lineIds, entered_strength: '500 mg' }));

  // A signature would turn this finding into a note, so each dose needs its own look.
  doses[0].slot = 'night';
  expect((await medicineOf('metformin')).signTogether).toEqual([]);
  expect((await saveReview({ ...await target(), kind: 'sign', lineIds, strength: '500 mg' })).kind).toBe('blocked');
});

test('the pharmacist identifies a medicine the patient rejected and the engine drafts its doses', async () => {
  const line = lineFor('bisoprolol');
  const row = current.medicines.find(({ id }) => id === line.medicine_id)!;
  Object.assign(row, { product_id: null, strength: null, times_per_day: null, frequency_source: null,
    confirmation: { product_id: null, confirmed_at: null, reason: 'rejected' } });
  Object.assign(line, { kind: 'unscheduled', slot: null, timing: null, dose_quantity: null, dose_unit: null, labels: null,
    rule_id: null, rule_version: null, reason: 'no-product', frequency_source: null, signed_by: null, signed_by_name: null, signed_at: null });
  current.selections = [{ id: row.id, source: 'camera', strength: null, frequency: null, answer: 'no', productId: 'bisoprolol' }];
  const medicine = (await detail()).medicines.find(({ id }) => id === row.id)!;
  expect(medicine).toMatchObject({ canIdentify: true, rejected: true, blockers: [{ code: 'confirm-medicine', remedy: 'identify' }] });
  const answer = { ...await target(), kind: 'identify', medicineId: row.id, productId: 'metformin', strength: '500 mg', frequency: 2,
    evidence: 'box-seen', note: null };
  expect((await saveReview(answer)).kind).toBe('blocked');
  expect((await saveReview({ ...answer, note: 'Saw the box' })).kind).toBe('saved');
  expect(service).toHaveBeenLastCalledWith('/rest/v1/rpc/resolve_console_medicine', expect.objectContaining({
    target_medicine: row.id, confirmation_evidence: 'box-seen', confirmation_note: 'Saw the box',
    product: expect.objectContaining({ id: 'metformin', strength: '500 mg', frequency: 2 }),
    drafted_lines: [
      expect.objectContaining({ kind: 'scheduled', slot: 'iftar', dose_quantity: 1, rule_id: 'metformin' }),
      expect.objectContaining({ kind: 'scheduled', slot: 'suhoor', dose_quantity: 1, timing: null }),
    ],
  }));
  row.inUse = true;
  expect((await detail()).medicines.find(({ id }) => id === row.id)!.canIdentify).toBe(false);
  expect((await saveReview({ ...answer, ...await target(), note: 'Saw the box' })).kind).toBe('blocked');
});

test('a clock time inside fasting hours is refused with its reason', async () => {
  const line = lineFor('bisoprolol');
  const row = current.medicines.find(({ id }) => id === line.medicine_id)!;
  Object.assign(row, { product_id: 'warfarin', confirmation: { product_id: 'warfarin', confirmed_at: reviewedAt, reason: null }, times_per_day: 1 });
  Object.assign(line, { kind: 'unscheduled', slot: null, dose_quantity: null, dose_unit: null, labels: null, rule_id: null,
    rule_version: null, reason: 'no-rule', frequency_source: null, signed_by: null, signed_by_name: null, signed_at: null });
  const attempt = async (clock: string) => saveReview({ ...await target(), kind: 'schedule', lineId: line.id, schedule: {
    slot: 'fixed-clock', clock, beforeMealMinutes: null, dose: 1, unit: 'prescribed-dose', prescriber: null,
  } });
  expect(await attempt('12:00')).toEqual({ kind: 'blocked', reasons: ['fixed-clock-outside-window'] });
  expect((await attempt('21:00')).kind).toBe('saved');
});

test('a confirmed medicine can be corrected after its doses were edited', async () => {
  const line = lineFor('levodopa');
  expect((await medicineOf('levodopa')).canIdentify).toBe(true);
  const edit = { id: caseId, plan_line_id: line.id, edited_at: parseUtcTime('2026-02-01T10:00:00Z'), note: 'Sent to prescriber',
    previous_value: line, new_value: line };
  current.version!.edits = [edit];
  expect(await medicineOf('levodopa')).toMatchObject({ canIdentify: true, lines: [{ sent: true }] });
  current.version!.edits.push({ ...edit, id: versionId, edited_at: parseUtcTime('2026-02-01T11:00:00Z'), note: null, new_value: { ...line,
    medicine_fields: { product: 'levodopa', strength: '100 mg', frequency: 1, evidence: 'box-seen' } } });
  expect(await medicineOf('levodopa')).toMatchObject({ canIdentify: true, lines: [{ sent: false }] });
});

test('an expired session is not reported as a changed case', async () => {
  const attempt = { ...await target(), kind: 'sign-fasting' };
  request.mockImplementation(async () => new Response(null, { status: 401 }));
  expect(await loadConsole(caseId)).toEqual({ kind: 'sign-in' });
  expect((await saveReview(attempt)).kind).toBe('signed-out');
  request.mockImplementation(async (path: string) => path.endsWith('console_review_case')
    ? Response.json(current) : new Response(null, { status: 401 }));
  expect((await saveReview(attempt)).kind).toBe('signed-out');
});
