// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { toast } from 'sonner';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import ConsolePage from '../app/[lang]/console/page';
import { parseUtcTime } from '../lib/contracts';
import type { MedicineReview, ReviewDetail, ReviewedLine } from '../lib/console-review/model';

const { loadConsole, editReview } = vi.hoisted(() => ({ loadConsole: vi.fn(), editReview: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('../lib/accounts/server', () => ({ requireRole: vi.fn() }));
vi.mock('../lib/supabase/actions', () => ({ signOut: vi.fn(), switchCaregiverAccount: vi.fn() }));
vi.mock('../lib/console-review/server', () => ({ loadConsole }));
vi.mock('../lib/console-review/actions', () => ({
  editReview, approveReview: vi.fn(), reviewRedFlags: vi.fn(),
}));

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  editReview.mockReset();
});
afterEach(cleanup);

const caseId = '71000000-0000-4000-8000-000000000009';
const staff = { id: '71000000-0000-4000-8000-000000000001', name: 'Demo Pharmacist', licence: 'demo-licence' };
const queue = [{ id: caseId, name: 'Abu Khalid', fake: true, category: 'high', score: 7, redFlags: [], unconfirmed: false, status: 'draft',
  submittedAt: '2026-12-10T09:00:00Z', medicineCount: 2 }];
const params = Promise.resolve({ lang: 'en' });

const line = {
  id: '71000000-0000-4000-8000-000000000021', kind: 'scheduled', slot: 'iftar', timing: null, dose_quantity: 2, dose_unit: 'prescribed-dose',
  labels: ['move'], rule_id: 'metformin', rule_version: '1', reason: null, warning_template_ids: [], frequency_source: 'patient-entered',
  signed_by: null, signed_by_name: null, signed_at: null, prescriber_name: null, prescriber_recorded_by: null, prescriber_recorded_by_name: null,
  prescriber_recorded_at: null, requires_prescriber: false, draftRule: true, sent: false, singleDose: false, remainingDoses: 0,
  timings: [{ value: 'suhoor', beforeMeal: false, usual: true }, { value: 'iftar', beforeMeal: false, usual: true },
    { value: 'night', beforeMeal: false, usual: false }],
} as unknown as ReviewedLine;
const medicine: MedicineReview = {
  id: '71000000-0000-4000-8000-000000000003', name: 'Metformin', productId: 'metformin', strength: '500 mg', form: null, frequency: 3,
  activeIngredient: 'metformin', strengthEntered: '500', frequencyEntered: '3', confirmed: true, photo: 'removed', source: 'camera',
  rejected: false, suggestedProduct: 'metformin', checkedBy: null, canIdentify: false, signTogether: [], lines: [line],
  blockers: [{ code: 'patient-entered', medicineIds: [], remedy: 'sign' }], warnings: [],
};
const levodopa: MedicineReview = { ...medicine, id: '71000000-0000-4000-8000-000000000004', name: 'Levodopa', productId: 'levodopa', lines: [],
  blockers: [{ code: 'waiting-for-prescriber', medicineIds: [], remedy: 'prescriber' }] };
const detail: ReviewDetail = {
  id: caseId, patientName: 'Abu Khalid', fake: true, category: 'high', score: 7, revision: 'r1',
  profile: { age: 58, weightKg: 82, sex: 'male', submittedAt: '2026-12-10T09:00:00Z' },
  redFlags: [], redFlagReview: null, newerRedFlagCase: null, laterCase: null, factors: [], riskReason: null, canStartRedFlagDraft: false,
  version: { id: caseId, status: 'draft', pharmacist_name: null, licence_number: null },
  medicines: [medicine, levodopa], edits: [], blockers: [], warnings: [], approvable: false, photoCleanup: false,
  products: [{ id: 'metformin', name: 'Metformin' }], leftOut: [],
};

async function open(changes: Partial<ReviewDetail> = {}, lang = 'en') {
  loadConsole.mockResolvedValue({ kind: 'ready', staff, queue, detail: { ...detail, ...changes } });
  return render(await ConsolePage({ params: Promise.resolve({ lang }), searchParams: Promise.resolve({ case: caseId }) }));
}

test.each([
  { lang: 'en', label: 'Sign out' },
  { lang: 'ar', label: 'تسجيل الخروج' },
])('offers sign-out in the signed-in pharmacist navigation in $lang', async ({ lang, label }) => {
  const route = { params: Promise.resolve({ lang }) };
  loadConsole.mockResolvedValueOnce({ kind: 'unavailable' });
  const view = render(await ConsolePage(route));
  expect(screen.queryByRole('button', { name: label })).toBeNull();

  loadConsole.mockResolvedValueOnce({ kind: 'ready', staff, queue, detail: null });
  view.rerender(await ConsolePage(route));
  const nav = screen.getByRole('navigation', { name: /Console navigation|لوحة التحكم/ });
  const button = within(nav).getByRole('button', { name: label });
  expect(button).toHaveProperty('type', 'submit');
  expect(button.closest('form')).toBe(nav.lastElementChild);
});

test('shows the submitted patient case in the pharmacist review queue', async () => {
  loadConsole.mockResolvedValue({ kind: 'ready', staff, queue, detail: null });
  render(await ConsolePage({ params, searchParams: Promise.resolve({}) }));
  const link = screen.getByRole('link', { name: /Abu Khalid/ });
  expect(link.getAttribute('href')).toBe('/console?case=' + caseId);
  expect(link.textContent).toContain('Medicines: 2');
  expect(within(link).getByText('High risk')).toBeTruthy();
});

test('the review queue can be searched by name and filtered', async () => {
  const other = { ...queue[0], id: '20000000-0000-4000-8000-0000000000ff', name: 'أمّ يوسف', category: 'low', redFlags: [], unconfirmed: false };
  loadConsole.mockResolvedValue({ kind: 'ready', staff, queue: [queue[0], other], detail: null });
  render(await ConsolePage({ params, searchParams: Promise.resolve({}) }));
  const patients = () => screen.queryAllByRole('link', { name: /Abu Khalid|يوسف/ }).map(({ textContent }) => textContent!.includes('Abu Khalid') ? 'Abu Khalid' : 'Umm Yousef');
  const search = screen.getByRole('searchbox', { name: 'Find a patient' });
  fireEvent.change(search, { target: { value: 'ام يوسف' } });
  expect(patients()).toEqual(['Umm Yousef']);
  fireEvent.change(search, { target: { value: '' } });
  fireEvent.click(screen.getByRole('button', { name: /^High risk/ }));
  expect(patients()).toEqual(['Abu Khalid']);
  fireEvent.change(search, { target: { value: 'nobody' } });
  expect(screen.getByRole('status').textContent).toBe('No patient matches.');
  fireEvent.click(screen.getByRole('button', { name: 'Show all' }));
  expect(patients()).toHaveLength(2);
});

test('holds approval, says how much is left and opens the first medicine that needs work', async () => {
  await open();
  const approve = screen.getByRole('button', { name: 'Approve plan' });
  expect(approve).toHaveProperty('disabled', true);
  expect(document.getElementById(approve.getAttribute('aria-describedby')!)!.textContent).toBe('Left to do: 2');
  expect(screen.getByText('58 years · Male · 82 kg', { exact: false })).toBeTruthy();
  expect(screen.getByRole('button', { name: /Metformin/ }).getAttribute('aria-expanded')).toBe('true');
  expect(screen.getByText('The patient entered how often they take it. Check it, then approve.')).toBeTruthy();
  expect(screen.getByText('Photo deleted after approval')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Show next' }));
  expect(screen.getByRole('button', { name: /Metformin/ }).getAttribute('aria-expanded')).toBe('false');
  expect(screen.getByRole('button', { name: /Levodopa/ }).getAttribute('aria-expanded')).toBe('true');
});

test('opens approval when nothing is left', async () => {
  await open({ approvable: true, medicines: [{ ...medicine, blockers: [] }] });
  expect(screen.getByRole('button', { name: 'Approve plan' })).toHaveProperty('disabled', false);
  expect(screen.getByText('Everything is checked')).toBeTruthy();
  expect(screen.getByText(/Approving as/).textContent).toContain('Demo Pharmacist');
});

test('a case finding comes before the medicines and shows the advice to approve', async () => {
  await open({ blockers: [{ code: 'fasting-not-advised', medicineIds: [], remedy: 'fasting' }] });
  const first = screen.getByRole('region', { name: 'Before the medicines' });
  expect(within(first).getByText('Fasting not advised. Pharmacist decides.')).toBeTruthy();
  expect(within(first).getByRole('button', { name: 'Approve this fasting advice' })).toBeTruthy();
  expect(screen.getByRole('button', { name: /Metformin/ }).getAttribute('aria-expanded')).toBe('false');
});

test('an unreviewed red flag is named in the reader’s language', async () => {
  await open({ redFlags: ['severe-kidney-disease'], version: null, canStartRedFlagDraft: true, medicines: [],
    blockers: [{ code: 'red-flags-unreviewed', medicineIds: [], remedy: 'red-flags' }] }, 'ar');
  expect(screen.getByText('مرض كلى شديد')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'راجعتها، ابدأ الخطة' })).toBeTruthy();
});

test('a reviewed red flag stays named for the next pharmacist', async () => {
  await open({ redFlags: ['severe-kidney-disease'],
    redFlagReview: { pharmacistName: 'Demo Pharmacist', licence: 'demo-licence', reviewedAt: parseUtcTime('2026-12-10T10:00:00Z') } });
  expect(screen.getByText('Severe kidney disease')).toBeTruthy();
});

test('an older request with red flags asks for a review and then leads to the newer request', async () => {
  const laterCase = '71000000-0000-4000-8000-000000000008';
  const older = { redFlags: ['severe-kidney-disease'], version: null, medicines: [], laterCase };
  const { unmount } = await open({ ...older,
    blockers: [{ code: 'red-flags-unreviewed', medicineIds: [], remedy: 'red-flags' }] });
  expect(screen.getByRole('button', { name: 'I reviewed these red flags' })).toBeTruthy();
  unmount();
  await open({ ...older, redFlagReview: { pharmacistName: 'Demo Pharmacist', licence: 'demo-licence', reviewedAt: parseUtcTime('2026-12-10T10:00:00Z') } });
  expect(screen.getByRole('link', { name: 'Open the newer request' }).getAttribute('href')).toBe('/console?case=' + laterCase);
});

test('a dose saved in another unit shows that unit and needs the amount again', async () => {
  await open({ medicines: [{ ...medicine, lines: [{ ...line, dose_unit: 'tablet' }],
    blockers: [{ code: 'unsupported-unit', medicineIds: [], remedy: 'timing' }] }] });
  expect(screen.getByText('2 tablet')).toBeTruthy();
  expect(screen.getByRole('spinbutton', { name: 'How many doses at this time' })).toHaveProperty('value', '');
});

test('a save that another pharmacist overtook says so outside the form that the refresh replaces', async () => {
  const notice = vi.spyOn(toast, 'error');
  editReview.mockResolvedValue({ kind: 'changed' });
  await open();
  fireEvent.click(screen.getByRole('button', { name: 'Change' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save and approve' }));
  await waitFor(() => expect(notice).toHaveBeenCalledOnce());
});

test('what the pharmacist typed stays when another pharmacist saves the same dose first', async () => {
  const page = async (saved: ReviewedLine, revision: string) => {
    loadConsole.mockResolvedValue({ kind: 'ready', staff, queue, detail: { ...detail, revision, medicines: [{ ...medicine, lines: [saved] }] } });
    return ConsolePage({ params, searchParams: Promise.resolve({ case: caseId }) });
  };
  editReview.mockResolvedValueOnce({ kind: 'changed' }).mockResolvedValueOnce({ kind: 'saved' });
  const { rerender } = render(await page(line, 'r1'));
  const dose = () => screen.getByRole('spinbutton', { name: 'How many doses at this time' });
  fireEvent.click(screen.getByRole('button', { name: 'Change' }));
  fireEvent.click(screen.getByRole('radio', { name: 'Night' }));
  fireEvent.change(dose(), { target: { value: '3' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save and approve' }));
  await screen.findByRole('alert');
  const theirs = { ...line, dose_quantity: 1, signed_at: parseUtcTime('2026-12-10T10:00:00Z') };
  rerender(await page(theirs, 'r2'));
  expect(screen.getByText('1 prescribed dose')).toBeTruthy();
  expect(dose()).toHaveProperty('value', '3');
  expect(screen.getByRole('radio', { name: 'Night' })).toHaveProperty('checked', true);
  expect(screen.getByRole('alert')).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: 'Save and approve' }));
  await waitFor(() => expect(screen.queryByRole('spinbutton')).toBeNull());
  expect(editReview).toHaveBeenLastCalledWith(expect.objectContaining({ revision: 'r2',
    schedule: expect.objectContaining({ slot: 'night', dose: 3 }) }));
  rerender(await page({ ...theirs, slot: 'night', dose_quantity: 3 }, 'r3'));
  fireEvent.click(screen.getByRole('button', { name: 'Change' }));
  expect(dose()).toHaveProperty('value', '3');
});

test('a field the pharmacist did not change follows what another pharmacist saved', async () => {
  const page = async (saved: ReviewedLine, revision: string) => {
    loadConsole.mockResolvedValue({ kind: 'ready', staff, queue, detail: { ...detail, revision, medicines: [{ ...medicine, lines: [saved] }] } });
    return ConsolePage({ params, searchParams: Promise.resolve({ case: caseId }) });
  };
  editReview.mockResolvedValue({ kind: 'changed' });
  const { rerender } = render(await page(line, 'r1'));
  const dose = () => screen.getByRole('spinbutton', { name: 'How many doses at this time' });
  fireEvent.click(screen.getByRole('button', { name: 'Change' }));
  fireEvent.change(dose(), { target: { value: '3' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save and approve' }));
  await screen.findByRole('alert');
  rerender(await page({ ...line, slot: 'night', dose_quantity: 1 }, 'r2'));
  expect(screen.getByRole('radio', { name: 'Night' })).toHaveProperty('checked', true);
  expect(dose()).toHaveProperty('value', '3');
  fireEvent.click(screen.getByRole('button', { name: 'Close' }));
  fireEvent.click(screen.getByRole('button', { name: 'Change' }));
  expect(dose()).toHaveProperty('value', '1');
});

test('an amount the pharmacist did not change follows what another pharmacist saved', async () => {
  const page = async (saved: ReviewedLine, revision: string) => {
    loadConsole.mockResolvedValue({ kind: 'ready', staff, queue, detail: { ...detail, revision, medicines: [{ ...medicine, lines: [saved] }] } });
    return ConsolePage({ params, searchParams: Promise.resolve({ case: caseId }) });
  };
  editReview.mockResolvedValue({ kind: 'changed' });
  const { rerender } = render(await page(line, 'r1'));
  fireEvent.click(screen.getByRole('button', { name: 'Change' }));
  fireEvent.click(screen.getByRole('radio', { name: 'Night' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save and approve' }));
  await screen.findByRole('alert');
  rerender(await page({ ...line, dose_quantity: 1 }, 'r2'));
  expect(screen.getByRole('spinbutton', { name: 'How many doses at this time' })).toHaveProperty('value', '1');
  fireEvent.click(screen.getByRole('button', { name: 'Save and approve' }));
  await waitFor(() => expect(editReview).toHaveBeenLastCalledWith(expect.objectContaining({ revision: 'r2',
    schedule: expect.objectContaining({ slot: 'night', dose: 1 }) })));
});

test('what was typed for a dose without a time stays when another pharmacist sets the time first', async () => {
  const page = async (saved: ReviewedLine, revision: string) => {
    loadConsole.mockResolvedValue({ kind: 'ready', staff, queue, detail: { ...detail, revision, medicines: [{ ...medicine, lines: [saved] }] } });
    return ConsolePage({ params, searchParams: Promise.resolve({ case: caseId }) });
  };
  editReview.mockResolvedValue({ kind: 'changed' });
  const { rerender } = render(await page({ ...line, slot: null }, 'r1'));
  fireEvent.click(screen.getByRole('radio', { name: 'Night' }));
  fireEvent.change(screen.getByRole('spinbutton', { name: 'How many doses at this time' }), { target: { value: '3' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save and approve' }));
  await screen.findByRole('alert');
  rerender(await page(line, 'r2'));
  expect(screen.getByRole('spinbutton', { name: 'How many doses at this time' })).toHaveProperty('value', '3');
  expect(screen.getByRole('radio', { name: 'Night' })).toHaveProperty('checked', true);
  fireEvent.click(screen.getByRole('button', { name: 'Close' }));
  expect(screen.queryByRole('spinbutton')).toBeNull();
});

test('a warning for a later dose shows before any dose can be approved', async () => {
  await open({ medicines: [{ ...medicine, lines: [line, { ...line, id: caseId, slot: 'suhoor',
    warning_template_ids: ['console.rule.sulfonylurea.suhoor-dose'] }] }] });
  const warning = screen.getByText(/a suhoor dose may need reducing/);
  const [approve] = screen.getAllByRole('button', { name: 'Approve dose' });
  expect(warning.compareDocumentPosition(approve) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

test('a refused correction keeps what the pharmacist typed', async () => {
  editReview.mockResolvedValue({ kind: 'blocked' });
  await open({ medicines: [{ ...medicine, canIdentify: true }] });
  fireEvent.click(screen.getByText('Correct the medicine details'));
  fireEvent.change(screen.getByRole('textbox', { name: 'Strength' }), { target: { value: '850 mg' } });
  fireEvent.click(screen.getByRole('radio', { name: 'I saw the box' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save medicine' }));
  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(editReview).toHaveBeenCalledWith(expect.objectContaining({ kind: 'identify', strength: '850 mg' }));
  expect(screen.getByRole('textbox', { name: 'Strength' })).toHaveProperty('value', '850 mg');
});

test('a save keeps the page, and a refusal shows its reason beside the form', async () => {
  editReview.mockResolvedValueOnce({ kind: 'blocked', reasons: ['fixed-clock-outside-window'] }).mockResolvedValueOnce({ kind: 'saved' });
  await open();
  fireEvent.click(screen.getByRole('button', { name: 'Change' }));
  fireEvent.click(screen.getByRole('radio', { name: 'Night' }));
  expect(screen.getByText(/Not the usual time for this medicine/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Save and approve' }));
  expect((await screen.findByRole('alert')).textContent).toContain('This clock time falls inside fasting hours');
  expect(editReview).toHaveBeenCalledWith(expect.objectContaining({ kind: 'schedule',
    schedule: expect.objectContaining({ slot: 'night', beforeMealMinutes: null, dose: 2 }) }));
  fireEvent.click(screen.getByRole('button', { name: 'Save and approve' }));
  await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  expect(screen.getByRole('button', { name: /Metformin/ }).getAttribute('aria-expanded')).toBe('true');
});

test('a dose that still needs its minutes shows the form, not an approval that cannot finish it', async () => {
  const unset = { ...line, slot: 'suhoor', timing: { kind: 'before-meal', minutes: { value: null, reason: 'not set' } },
    timings: [{ value: 'suhoor', beforeMeal: true, usual: true }] } as unknown as ReviewedLine;
  await open({ medicines: [{ ...medicine, lines: [unset],
    blockers: [{ code: 'before-meal-timing-unset', medicineIds: [], remedy: 'timing' }] }] });
  expect(screen.getByRole('spinbutton', { name: 'Minutes before suhoor' })).toHaveProperty('required', true);
  expect(screen.queryByRole('button', { name: 'Approve dose' })).toBeNull();
});

test('a medicine the patient rejected asks for the product, the evidence and an explanation', async () => {
  await open({ medicines: [{ ...medicine, name: '', productId: null, rejected: true, canIdentify: true, frequency: null,
    blockers: [{ code: 'confirm-medicine', medicineIds: [], remedy: 'identify' }] }] });
  expect(screen.getByText('The patient said this is not their medicine')).toBeTruthy();
  expect(screen.getByRole('combobox', { name: 'Medicine' })).toHaveProperty('value', '');
  expect(screen.getByRole('textbox', { name: 'Why is this different from the patient’s answer?' })).toHaveProperty('required', true);
  expect(screen.queryByRole('radio', { name: 'I read the box photo' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Approve dose' })).toBeNull();
});

test('a plan that leaves out a current medicine needs a check before approval', async () => {
  await open({ medicines: [{ ...medicine, blockers: [] }], approvable: true, leftOut: ['Warfarin 5 mg'] });
  expect(screen.getByText('Warfarin 5 mg')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Approve plan' })).toHaveProperty('disabled', true);
  fireEvent.click(screen.getByRole('checkbox', { name: /these medicines should stop/ }));
  expect(screen.getByRole('button', { name: 'Approve plan' })).toHaveProperty('disabled', false);
});

test('a medicine that joins the list of stopped medicines needs a new check', async () => {
  const ready = { medicines: [{ ...medicine, blockers: [] }], approvable: true };
  const { rerender } = await open({ ...ready, leftOut: ['Warfarin 5 mg'] });
  fireEvent.click(screen.getByRole('checkbox', { name: /these medicines should stop/ }));
  loadConsole.mockResolvedValue({ kind: 'ready', staff, queue, detail: { ...detail, ...ready, revision: 'r2', leftOut: ['Warfarin 5 mg', 'Digoxin 125 micrograms'] } });
  rerender(await ConsolePage({ params, searchParams: Promise.resolve({ case: caseId }) }));
  expect(screen.getByRole('checkbox', { name: /these medicines should stop/ })).toHaveProperty('checked', false);
  expect(screen.getByRole('button', { name: 'Approve plan' })).toHaveProperty('disabled', true);
});
