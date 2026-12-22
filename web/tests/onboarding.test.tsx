// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { accountCopy } from '../lib/accounts/copy';
import { onboardingCopy } from '../lib/onboarding/copy';
import ProfilePage from '../app/[lang]/profile/page';
import ScanPage from '../app/[lang]/scan/page';

const { request, setCookie } = vi.hoisted(() => ({ request: vi.fn(), setCookie: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('../lib/supabase/session', () => ({
  readSupabaseAccessToken: async () => 'test-access-token',
  requestSupabase: request,
}));
vi.mock('next/headers', () => ({ cookies: async () => ({ set: setCookie }) }));

const pharmacyId = 'e25b28d7-419f-4779-81da-320e06bcc121';
const patientId = '6c8734e3-a43c-4f95-ab51-42674a962a05';
const pharmacy = 'Test pharmacy';
const profile = { id: patientId, language: 'en', city: 'Doha', ageYears: null, weightKg: null, pharmacyId: null };
const account = {
  accountId: patientId, patient: profile, pharmacies: [{ id: pharmacyId, name: pharmacy }],
  consent: false, keepPhotos: null, photoConsentId: null, fake: false,
};

beforeEach(() => {
  setCookie.mockReset();
  request.mockReset().mockImplementation(async (path: string) => {
    if (path !== '/rest/v1/rpc/patient_onboarding') throw new Error('Unexpected request ' + path);
    return Response.json(account);
  });
});
afterEach(cleanup);

test.each([
  { lang: 'en', age: 'Age (years)', weight: 'Weight (kg)', city: 'City', doha: 'Doha', pharmacy: 'Pharmacy',
    next: 'Continue', consent: 'I agree to the use of my information as described above.',
    photos: 'Delete after pharmacist approval', save: 'Save and continue', scan: 'Scan medicines',
    sex: 'Sex', ageInput: '62', weightInput: '71.5', keepPhotos: false },
  { lang: 'ar', age: 'العمر (بالسنوات)', weight: 'الوزن (كغ)', city: 'المدينة', doha: 'الدوحة', pharmacy: 'الصيدلية',
    next: 'متابعة', consent: 'أوافق على استخدام معلوماتي كما هو موضح أعلاه.',
    photos: 'الاحتفاظ بالصور', save: 'حفظ ومتابعة', scan: 'مسح الأدوية',
    sex: 'الجنس', ageInput: '٦٢', weightInput: '٧١٫٥', keepPhotos: true },
])('saves a patient profile and consent in $lang', async (copy) => {
  const savedRow = { id: patientId, language: copy.lang, sex: 'female', city: 'Doha', ageYears: 62, weightKg: 71.5, pharmacyId };
  let stored: typeof savedRow | undefined;
  request.mockImplementation(async (path: string, input: {
    profile_language: string; profile_city: string; profile_age: number; profile_weight: number; profile_sex: string; selected_pharmacy: string;
  }) => {
    if (path === '/rest/v1/rpc/patient_onboarding') return Response.json({ ...account, patient: stored ?? profile });
    if (path !== '/rest/v1/rpc/save_patient_onboarding') throw new Error('Unexpected request ' + path);
    stored = {
      id: patientId, language: input.profile_language, sex: input.profile_sex, city: input.profile_city,
      ageYears: input.profile_age, weightKg: input.profile_weight, pharmacyId: input.selected_pharmacy,
    };
    return Response.json(stored);
  });
  render(await ProfilePage({ params: Promise.resolve({ lang: copy.lang }) }));
  fireEvent.change(screen.getByLabelText(copy.age), { target: { value: copy.ageInput } });
  fireEvent.change(screen.getByLabelText(copy.weight), { target: { value: copy.weightInput } });
  fireEvent.change(screen.getByLabelText(copy.sex), { target: { value: 'female' } });
  expect(screen.getByLabelText(copy.city)).toHaveProperty('value', copy.doha);
  fireEvent.change(screen.getByLabelText(copy.pharmacy), { target: { value: pharmacyId } });
  fireEvent.click(screen.getByRole('button', { name: copy.next }));
  expect(request).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByLabelText(copy.consent));
  fireEvent.click(screen.getByLabelText(copy.photos));
  fireEvent.click(screen.getByRole('button', { name: copy.save }));
  await waitFor(() => expect(screen.getByRole('link', { name: copy.scan }).getAttribute('href')).toBe(
    copy.lang === 'ar' ? '/ar/scan' : '/scan',
  ));
  expect(request).toHaveBeenLastCalledWith('/rest/v1/rpc/save_patient_onboarding', {
    profile_language: copy.lang, profile_city: 'Doha', profile_age: 62, profile_weight: 71.5, profile_sex: 'female',
    selected_pharmacy: pharmacyId, data_consent: true, keep_box_photos: copy.keepPhotos,
    expected_photo_consent: null, expected_patient: patientId,
  }, 'test-access-token');
  expect(stored).toEqual(savedRow);
  expect(setCookie).toHaveBeenCalledWith('reflow-language', copy.lang, expect.objectContaining({ path: '/' }));
  cleanup();
  render(await ProfilePage({ params: Promise.resolve({ lang: copy.lang }) }));
  expect(screen.getByLabelText(copy.age)).toHaveProperty('value', copy.ageInput);
  expect(screen.getByLabelText(copy.sex)).toHaveProperty('value', 'female');
  expect(screen.getByLabelText(copy.weight)).toHaveProperty('value', copy.weightInput);
});

test('requires consent and a photo choice before saving or opening the scan step', async () => {
  const route = { params: Promise.resolve({ lang: 'en' }) };
  render(await ProfilePage(route));
  fireEvent.change(screen.getByLabelText('Age (years)'), { target: { value: '62' } });
  fireEvent.change(screen.getByLabelText('Weight (kg)'), { target: { value: '71.5' } });
  fireEvent.change(screen.getByLabelText('Pharmacy'), { target: { value: pharmacyId } });
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  expect(screen.getByLabelText('Sex').getAttribute('aria-invalid')).toBe('true');
  fireEvent.change(screen.getByLabelText('Sex'), { target: { value: 'male' } });
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  const save = screen.getByRole('button', { name: 'Save and continue' });
  fireEvent.click(screen.getByLabelText('I agree to the use of my information as described above.'));
  expect(save).toHaveProperty('disabled', true);
  fireEvent.click(screen.getByLabelText('I agree to the use of my information as described above.'));
  fireEvent.click(screen.getByLabelText('Delete after pharmacist approval'));
  expect(save).toHaveProperty('disabled', true);
  expect(request).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('link', { name: 'Scan medicines' })).toBeNull();
  cleanup();
  render(await ScanPage(route));
  expect(screen.getByRole('link', { name: 'Complete profile and consent' }).getAttribute('href')).toBe('/profile');
  expect(screen.queryByRole('link', { name: 'Continue to health questions' })).toBeNull();
});

test('opens the scan step after the patient row and consent have been saved', async () => {
  request.mockResolvedValueOnce(Response.json({
    ...account, patient: { ...profile, ageYears: 62, weightKg: 71.5, pharmacyId },
    consent: true, keepPhotos: false, photoConsentId: 'a5666581-75de-40db-acf6-b8914f9385cb',
  })).mockResolvedValueOnce(Response.json([]));
  render(await ScanPage({ params: Promise.resolve({ lang: 'en' }) }));
  expect(screen.getByRole('button', { name: 'Take a photo' })).toBeTruthy();
  expect(screen.queryByRole('link', { name: 'Continue to health questions' })).toBeNull();
});

test('identifies the first invalid profile field and names the recovery', async () => {
  render(await ProfilePage({ params: Promise.resolve({ lang: 'en' }) }));
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  const age = screen.getByLabelText('Age (years)');
  expect(age.getAttribute('aria-invalid')).toBe('true');
  expect(document.activeElement).toBe(age);
  expect(screen.getByText('Enter your age in whole years.')).toBeTruthy();
});

test.each(['en', 'ar'] as const)('demo disclosure stays visible on profile and consent in %s', async (lang) => {
  request.mockResolvedValueOnce(Response.json({ ...account, fake: true,
    patient: { ...profile, ageYears: 62, weightKg: 71.5, sex: 'female', pharmacyId } }));
  const copy = onboardingCopy[lang];
  render(await ProfilePage({ params: Promise.resolve({ lang }) }));
  expect(screen.getByText(accountCopy[lang].demoWarning)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: copy.next }));
  expect(await screen.findByRole('heading', { name: copy.consentTitle })).toBeTruthy();
  expect(screen.getByText(accountCopy[lang].demoWarning)).toBeTruthy();
});
