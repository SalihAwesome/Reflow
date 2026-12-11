// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import HealthPage from '../app/[lang]/health/page';
import DraftPage from '../app/[lang]/draft/page';
import { healthQuestions } from '../lib/engine/red-flags';
import { assessHealth } from '../lib/intake/server';
import { renderTemplate } from '../lib/messages';
import seed from '../../supabase/seed/fake-risk-answers.json';
import medicines from '../../supabase/seed/fake-abu-khalid-medicines.json';

const { request, service } = vi.hoisted(() => ({ request: vi.fn(), service: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('../lib/supabase/session', () => ({
  readSupabaseAccessToken: async () => 'test-session',
  requestSupabase: request,
  requestSupabaseAsService: service,
}));

const patientId = 'd0000000-0000-4000-8000-000000000004';
const pharmacyId = 'd0000000-0000-4000-8000-000000000001';
const intakeId = '2188ea6c-9e4d-4d92-8c3d-2d17a496eba5';
const caseId = '2188ea6c-9e4d-4d92-8c3d-2d17a496eba6';
const en = { params: Promise.resolve({ lang: 'en' }) };
const selections = medicines.medicines.map(({ id, productId }) => ({
  id, productId, source: 'cache', strength: null, frequency: null,
}));
const draft = {
  id: caseId, status: 'draft', category: 'high', redFlags: [], fastAnyway: false,
  medicineProductIds: selections.map(({ productId }) => productId),
};

let sex: 'male' | 'female' | null;
beforeEach(() => {
  sex = null;
  request.mockReset().mockImplementation(async (path: string) => {
    if (path.endsWith('/patient_onboarding')) return Response.json({
      accountId: patientId, patient: { id: patientId, sex, city: 'Doha', language: 'en', ageYears: 62, weightKg: 71, pharmacyId },
      pharmacies: [{ id: pharmacyId, name: 'Reflow Demo Pharmacy' }],
      consent: true, keepPhotos: false, photoConsentId: null, fake: true,
    });
    if (path.endsWith('/patient_scan_intake')) return Response.json({ id: intakeId, selections, submitted: false });
    if (path.endsWith('/patient_waiting_case')) return Response.json({
      ...draft, lines: [{ slot: 'iftar', dose: 2, time: '19:00' }],
    });
    throw new Error('Unexpected RPC ' + path);
  });
  service.mockReset().mockResolvedValue(Response.json(caseId));
});
afterEach(cleanup);

function answerQuestions(pregnancy: 'yes' | 'no' | 'skipped' = 'no') {
  const questions = healthQuestions.questions.filter(({ id }) => pregnancy !== 'skipped' || id !== 'pregnancy');
  for (const [index, question] of questions.entries()) {
    const expected = question.id === 'pregnancy' ? pregnancy
      : question.id === 'red-flags' ? 'none' : Reflect.get(seed.answers, question.id);
    const answer = question.answers.find(({ id }) => id === expected);
    if (!answer) throw new Error('Missing test answer for ' + question.id);
    fireEvent.click(screen.getByLabelText(renderTemplate(answer.templateId, {}, 'en')));
    fireEvent.click(screen.getByRole('button', { name: index === questions.length - 1 ? 'Review answers' : 'Next question' }));
  }
}

test('answers the health questions and sends a case to the chosen pharmacy', async () => {
  render(await HealthPage(en));
  answerQuestions();
  expect(await screen.findByText('Fasting not advised. Pharmacist decides.')).toBeTruthy();
  fireEvent.click(screen.getByLabelText('I plan to fast anyway'));
  fireEvent.click(screen.getByRole('button', { name: 'Send to my pharmacy' }));
  await waitFor(() => expect(service).toHaveBeenCalledWith('/rest/v1/rpc/submit_patient_case', expect.objectContaining({
    expected_patient: patientId, expected_pharmacy: pharmacyId, expected_intake: intakeId,
    assessment: expect.objectContaining({ category: 'high', score: 7, fastAnyway: true }),
  })));
  expect(await screen.findByRole('link', { name: 'See what you sent' })).toHaveProperty('pathname', '/draft');
});

test('a male patient completes the questionnaire without a pregnancy question', async () => {
  sex = 'male';
  render(await HealthPage(en));
  answerQuestions('skipped');
  expect(await screen.findByText('Fasting not advised. Pharmacist decides.')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Send to my pharmacy' }));
  await waitFor(() => expect(service).toHaveBeenCalledWith('/rest/v1/rpc/submit_patient_case', expect.objectContaining({
    assessment: expect.objectContaining({
      sex: 'male', derivedAnswers: ['pregnancy'], answers: expect.objectContaining({ pregnancy: 'no' }),
      conditions: expect.arrayContaining([healthQuestions.answeredMarker.prefix + 'pregnancy']),
    }),
  })));
});

test('answers given before the profile sex changed must be reviewed again', async () => {
  const answers = Object.fromEntries(healthQuestions.questions.map(({ id }) => [
    id, id === 'pregnancy' ? 'yes' : id === 'red-flags' ? 'none' : Reflect.get(seed.answers, id),
  ]));
  const input = { intakeId, answers, fastAnyway: false };
  const skipped = { ...input, answers: { ...answers, pregnancy: null } };
  sex = 'female';
  expect(await assessHealth(input, false)).toMatchObject({ kind: 'assessed', summary: { redFlags: ['pregnancy'] } });
  expect(await assessHealth(skipped, true)).toEqual({ kind: 'stale' });
  sex = 'male';
  expect(await assessHealth(input, true)).toEqual({ kind: 'stale' });
  expect(await assessHealth({ ...input, answers: { ...answers, pregnancy: 'no' } }, true)).toEqual({ kind: 'stale' });
  expect(service).not.toHaveBeenCalled();
  expect(await assessHealth(skipped, false)).toMatchObject({ kind: 'assessed', summary: { redFlags: [] } });
});

test.each([null, 'female'] as const)('a red flag requires pharmacist or doctor review and offers no fast-anyway choice for sex %s', async (savedSex) => {
  sex = savedSex;
  render(await HealthPage(en));
  answerQuestions('yes');
  expect(await screen.findByText('A pharmacist or doctor will review your case first.')).toBeTruthy();
  expect(screen.getByText('Fasting not advised. Pharmacist decides.')).toBeTruthy();
  expect(screen.getByText('Fasting is unsafe.')).toBeTruthy();
  expect(screen.queryByLabelText('I plan to fast anyway')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Send to my pharmacy' }));
  await waitFor(() => expect(service).toHaveBeenCalledWith('/rest/v1/rpc/submit_patient_case', expect.objectContaining({
    assessment: expect.objectContaining({ redFlags: ['pregnancy'], fastAnyway: false }),
    draft: null,
  })));
});

test('the waiting screen and plan API expose medicine names without draft times or doses', async () => {
  render(await DraftPage(en));
  expect(screen.getByRole('heading', { name: 'Waiting for pharmacist' })).toBeTruthy();
  expect(screen.getByText('Metformin')).toBeTruthy();
  expect(screen.queryByText(/19:00|Iftar|Doses: 2/)).toBeNull();
  const { GET } = await import('../app/api/plan/route');
  const response = await GET();
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual(draft);
});

test('the waiting screen lists every medicine sent, including one nobody has identified', async () => {
  request.mockResolvedValueOnce(Response.json({ ...draft, medicines: ['metformin', null] }));
  render(await DraftPage(en));
  expect(within(screen.getByRole('main')).getAllByRole('listitem').map(({ textContent }) => textContent)).toEqual([
    expect.stringContaining('Metformin'), 'Medicine sent for identification',
  ]);
});

test('a low diabetes score does not reassure a patient who has a red flag', async () => {
  request.mockResolvedValueOnce(Response.json({
    ...draft, status: 'review', category: 'low', redFlags: ['uncontrolled-epilepsy'],
  }));
  render(await DraftPage(en));
  expect(screen.getByText('Low risk')).toBeTruthy();
  expect(screen.getByText('A pharmacist or doctor will review your case first.')).toBeTruthy();
  expect(screen.queryByText(/Fasting is likely safe/)).toBeNull();
  expect(screen.getByRole('link', { name: /Afandi/ })).toBeTruthy();
});
