import { randomUUID } from 'node:crypto';
import { expect, test, vi } from 'vitest';
import accounts from '../../../supabase/seed/demo-accounts.json';
import riskSeed from '../../../supabase/seed/fake-risk-answers.json';
import { loadDemo } from '../../../tools/load-demo.mjs';
import { signInWithPassword } from '../../lib/accounts/server';
import { wallTime } from '../../lib/clock';
import { commitApproval, loadConsole, saveReview } from '../../lib/console-review/server';
import type { EditInput, MedicineReview } from '../../lib/console-review/model';
import { topics } from '../../lib/contracts';
import { assessHealth, loadHealth } from '../../lib/intake/server';
import { doseOccurrenceId } from '../../lib/daily-use/occurrence';
import { readDailyDetails } from '../../lib/daily-use/server';
import { loadOnboarding, saveOnboarding } from '../../lib/onboarding/server';
import type { ProfileInput } from '../../lib/onboarding/model';
import { loadPatientPlan } from '../../lib/patient-plan/server';
import { stageConfirmedScan } from '../../lib/reading/scan-submission';
import { readSupabaseAccessToken, requestSupabase, requestSupabaseAsService } from '../../lib/supabase/session';

// Walks two fictional patients through the app. build-demo.mjs then saves every row that the app wrote.
// Abu Khalid ends with an active plan. Umm Yousef ends with a case that waits for the pharmacist.

vi.mock('server-only', () => ({}));
const jar = vi.hoisted(() => new Map<string, string>());
vi.mock('next/headers', () => ({ cookies: async () => ({
  get: (name: string) => jar.has(name) ? { value: jar.get(name) } : undefined,
  set: (name: string, value: string) => void jar.set(name, value),
  delete: ({ name }: { name: string }) => void jar.delete(name),
}) }));

const password = process.env.REFLOW_DEMO_PASSWORD ?? '';
const account = (email: string) => accounts.find((entry) => entry.email === email)!;

async function signIn(email: string) {
  jar.clear();
  expect(await signInWithPassword(email, password, false), 'sign-in of ' + email).toMatchObject({ kind: 'signed-in' });
}

async function rpc(name: string, body: object, asService = false) {
  const path = '/rest/v1/rpc/' + name;
  const response = await (asService ? requestSupabaseAsService(path, body) : requestSupabase(path, body, await readSupabaseAccessToken()));
  if (!response.ok) throw new Error(name + ': ' + await response.text());
  return response.json();
}

type Entry = { productId: string; strength: string; frequency: string };
async function sendCase(email: string, profile: Pick<ProfileInput, 'sex' | 'ageYears' | 'weightKg'>, medicines: Entry[],
  answers: Record<string, string | string[]>) {
  await signIn(email);
  const { id } = account(email);
  const onboarding = await loadOnboarding();
  if (onboarding.kind !== 'ready') throw new Error('The profile did not load');
  expect(await saveOnboarding({
    ...profile, language: 'ar', city: 'Doha', pharmacyId: onboarding.pharmacies.find(({ name }) => name === 'Reflow Demo Pharmacy')!.id,
    consent: true, keepPhotos: false, photoConsentId: onboarding.photoConsentId, accountId: id,
  })).toMatchObject({ kind: 'saved' });

  const form = new FormData();
  form.set('selections', JSON.stringify({ patientId: id, scanId: randomUUID(), selections: medicines.map((medicine) => ({
    ...medicine, source: 'manual', answer: 'yes', receipt: null,
  })) }));
  expect(await stageConfirmedScan(form, { id, fake: true })).toBe('saved');
  const health = await loadHealth();
  if (health.kind !== 'ready') throw new Error('The scan did not load');
  const result = await assessHealth({ intakeId: health.intake.id, answers, fastAnyway: true }, true);
  if (result.kind !== 'submitted') throw new Error('The case was not sent: ' + result.kind);
  return result.id;
}

async function openCase(caseId: string) {
  const state = await loadConsole(caseId);
  if (state.kind !== 'ready' || !state.detail?.version) throw new Error('The case did not open');
  const { detail, staff } = state;
  return { detail, target: { caseId, actor: staff.id, revision: detail.revision, versionId: detail.version!.id } };
}

type Schedule = Extract<EditInput, { kind: 'schedule' }>['schedule'];
const dose = (slot: Schedule['slot'], quantity = 1, more: Partial<Schedule> = {}): Schedule => ({
  slot, clock: null, beforeMealMinutes: null, dose: quantity, unit: 'prescribed-dose', prescriber: null, ...more,
});

// Each edit needs the revision that the edit before it produced, as on the review page.
async function edit(caseId: string, productId: string, change: (medicine: MedicineReview) => object) {
  const { detail, target } = await openCase(caseId);
  const medicine = detail.medicines.find((entry) => entry.productId === productId || entry.suggestedProduct === productId)!;
  expect(await saveReview({ ...target, ...change(medicine) }), productId).toEqual({ kind: 'saved' });
}

const noFlags = { 'red-flags': ['none'] };
// The app works out treatment and fasting hours itself, and it never asks a man about pregnancy.
const abuKhalidAnswers = Object.fromEntries(Object.entries(riskSeed.answers)
  .filter(([question]) => !['treatment', 'fasting-hours', 'pregnancy'].includes(question)));

test('builds the demo', async () => {
  const endpoint = process.env.SUPABASE_URL ?? '';
  if (!['127.0.0.1', 'localhost'].includes(new URL(endpoint).hostname)) throw new Error('Build the demo on a local Supabase only');
  await loadDemo({ log: () => {}, demo: { fake: true, savedAt: new Date(wallTime()).toISOString(), tables: {}, rules: [] } });

  const medicines = [
    { productId: 'insulin-glargine', strength: '100 units/ml', frequency: '1' },
    { productId: 'gliclazide-mr', strength: '60 mg', frequency: '1' },
    { productId: 'metformin', strength: '500 mg', frequency: '3' },
    { productId: 'bisoprolol', strength: '5 mg', frequency: '1' },
    // The brief says four a day. The levodopa rule has three times, so three keeps each dose apart.
    { productId: 'levodopa', strength: '100 mg', frequency: '3' },
  ];
  const caseId = await sendCase('patient@reflow.test', { sex: 'male', ageYears: 62, weightKg: 82 }, medicines, { ...abuKhalidAnswers, ...noFlags });

  await signIn('pharmacist@reflow.test');
  for (const { productId, strength, frequency } of medicines) {
    const { detail } = await openCase(caseId);
    if (detail.medicines.find((entry) => entry.suggestedProduct === productId)!.confirmed) continue;
    await edit(caseId, productId, ({ id }) => ({
      kind: 'identify', medicineId: id, productId, strength, frequency: Number(frequency), evidence: 'box-seen', note: 'Fictional box for the demo.',
    }));
  }
  const prescriber = 'Demo Doctor';
  await edit(caseId, 'insulin-glargine', ({ lines }) => ({ kind: 'note', lineId: lines[0].id, note: 'The doctor lowers the insulin dose for the fasting month.' }));
  await edit(caseId, 'insulin-glargine', ({ lines }) => ({ kind: 'schedule', lineId: lines[0].id, schedule: dose('iftar', 0.75, { prescriber }) }));
  await edit(caseId, 'gliclazide-mr', ({ lines }) => ({ kind: 'sign', lineIds: [lines[0].id] }));
  await edit(caseId, 'metformin', ({ signTogether }) => ({ kind: 'sign', lineIds: signTogether }));
  await edit(caseId, 'bisoprolol', ({ lines }) => ({ kind: 'sign', lineIds: [lines[0].id] }));
  await edit(caseId, 'levodopa', ({ lines }) => ({ kind: 'schedule', lineId: lines[0].id, schedule: dose('iftar', 1, { prescriber }) }));
  for (const slot of ['night', 'suhoor'] as const) {
    await edit(caseId, 'levodopa', ({ lines }) => ({ kind: 'schedule', lineId: lines[0].id, schedule: dose(slot, 1, { prescriber, additional: true }) }));
  }
  let review = await openCase(caseId);
  expect(await saveReview({ ...review.target, kind: 'sign-fasting' })).toEqual({ kind: 'saved' });
  review = await openCase(caseId);
  expect(review.detail.blockers.concat(review.detail.medicines.flatMap(({ blockers }) => blockers))).toEqual([]);
  expect(await commitApproval({ ...review.target, leftOut: review.detail.leftOut })).toEqual({ kind: 'approved' });

  await signIn('patient@reflow.test');
  await rpc('accept_plan_version', { version_id: review.target.versionId });
  const invitation = await rpc('create_caregiver_invite', {});
  const plan = await loadPatientPlan();
  if (plan.kind !== 'ready' || !plan.plan.active) throw new Error('The plan is not active');
  const doses = (await readDailyDetails(plan.plan.active, plan.plan)).doses!;
  expect(doses).toHaveLength(8);

  // One missed iftar dose, so the caregiver page and the board have an alert to show.
  const missed = doses.find(({ name }) => /bisoprolol/i.test(name))!;
  const day = 86_400_000;
  const due = Date.parse(missed.scheduledAt) + (Date.parse(missed.scheduledAt) < wallTime() ? day : 0);
  expect(await rpc('monitor_closed_dose', {
    plan_version: missed.versionId, dose: await doseOccurrenceId(missed.lineId, due), slot: 'iftar', closed_at: new Date(due + topics.slots.ordinaryDueMinutes.value * 60_000).toISOString(),
  }, true)).toBe(true);

  await signIn('caregiver@reflow.test');
  expect(await rpc('accept_caregiver_invite', { invitation })).toBe(true);

  await sendCase('review@reflow.test', { sex: 'female', ageYears: 54, weightKg: 70 }, [
    { productId: 'metformin', strength: '500 mg', frequency: '3' },
    { productId: 'gliclazide-mr', strength: '30 mg', frequency: '1' },
    { productId: 'atorvastatin', strength: '20 mg', frequency: '1' },
  ], {
    pregnancy: 'no', 'diabetes-type': 'type-2-or-other', duration: 'less-than-10-years', hypoglycemia: 'none-in-4-weeks', a1c: 'below-7.5',
    'glucose-monitoring': 'as-indicated', 'hyperglycemic-emergencies': 'none-in-6-months', macrovascular: 'none', nephropathy: 'egfr-above-60',
    'other-microvascular': 'zero', 'cognition-frailty': 'normal', 'physical-labor': 'low', 'fasting-education': 'yes', ...noFlags,
  });
});
