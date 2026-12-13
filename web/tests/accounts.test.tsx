// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import CaregiverPage from '../app/[lang]/caregiver/page';
import DemoClockPage from '../app/[lang]/console/demo/page';
import ConsolePage from '../app/[lang]/console/page';
import MonitorPage from '../app/[lang]/console/monitor/page';
import ReportsPage from '../app/[lang]/console/reports/page';
import ProfilePage from '../app/[lang]/profile/page';
import { renderTemplate } from '../lib/messages';
import { signInDemoPatient, signUpPatient } from '../lib/onboarding/actions';
import { onboardingCopy } from '../lib/onboarding/copy';
import { signOut } from '../lib/supabase/actions';

const { getCookie, setCookie, deleteCookie, redirect, revalidatePath } = vi.hoisted(() => ({
  getCookie: vi.fn(), setCookie: vi.fn(), deleteCookie: vi.fn(), redirect: vi.fn(), revalidatePath: vi.fn(),
}));
vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: getCookie, set: setCookie, delete: deleteCookie }) }));
vi.mock('next/navigation', async (importOriginal) => ({
  ...await importOriginal<typeof import('next/navigation')>(), redirect, useRouter: () => ({ refresh: vi.fn() }),
}));
vi.mock('next/cache', () => ({ revalidatePath }));

const patientId = 'd0000000-0000-4000-8000-000000000004';
const password = 'fixture-password-42';
const serviceKey = 'test-service-role-key';
const email = 'new-patient@reflow.test';
const adminPath = '/auth/v1/admin/users';
const tokenPath = '/auth/v1/token?grant_type=password';
const accountPath = '/rest/v1/rpc/clock_account';
const appUserPath = '/rest/v1/app_users';
const fetchMock = vi.fn<(url: URL, init: RequestInit) => Promise<Response>>();

function credentials(value = password) {
  const form = new FormData();
  form.set('name', ' New Patient ');
  form.set('email', email);
  form.set('password', value);
  form.set('role', 'pharmacist');
  return form;
}

function requestLog() {
  return fetchMock.mock.calls.map(([url, init]) => ({
    path: url.pathname + url.search, method: init.method, body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined,
  }));
}

beforeEach(() => {
  vi.stubEnv('SUPABASE_URL', 'https://supabase.invalid');
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', serviceKey);
  vi.stubEnv('SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_test');
  vi.stubEnv('REFLOW_DEMO_PASSWORD', undefined);
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockReset().mockRejectedValue(new Error('Unexpected request'));
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
  sessionStorage.removeItem('reflow-caregiver-invitation');
  localStorage.removeItem('reflow.tour.patient');
  Reflect.deleteProperty(navigator, 'serviceWorker');
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

test.each(['en', 'ar'])('revokes the current session and signs out to /%s', async (lang) => {
  getCookie.mockReturnValueOnce({ value: 'session-fixture' });
  fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
  await signOut(lang);
  expect(getCookie).toHaveBeenCalledWith('reflow-access-token');
  expect(requestLog()).toEqual([{ path: '/auth/v1/logout?scope=local', method: 'POST', body: {} }]);
  expect(new Headers(fetchMock.mock.calls[0][1].headers).get('Authorization')).toBe('Bearer session-fixture');
  expect(deleteCookie).toHaveBeenCalledWith({ name: 'reflow-access-token', path: '/' });
  expect(redirect).toHaveBeenCalledWith('/' + lang);
});

test.each(['HTTP error', 'timeout', 'missing cookie'])('still signs out after a %s', async (failure) => {
  if (failure !== 'missing cookie') getCookie.mockReturnValueOnce({ value: 'session-fixture' });
  if (failure === 'HTTP error') fetchMock.mockResolvedValueOnce(new Response(null, { status: 503 }));
  if (failure === 'timeout') fetchMock.mockRejectedValueOnce(new DOMException('Timed out', 'TimeoutError'));
  await signOut('ar');
  expect(fetchMock).toHaveBeenCalledTimes(failure === 'missing cookie' ? 0 : 1);
  expect(deleteCookie).toHaveBeenCalledWith({ name: 'reflow-access-token', path: '/' });
  expect(redirect).toHaveBeenCalledWith('/ar');
});

test.each([
  { lang: 'en', label: 'Sign out' },
  { lang: 'ar', label: 'تسجيل الخروج' },
])('submits sign-out only from a signed-in profile in $lang', async ({ lang, label }) => {
  const route = { params: Promise.resolve({ lang }) };
  const view = render(await ProfilePage(route));
  expect(screen.queryByRole('button', { name: label })).toBeNull();

  const cookie = { value: 'session-fixture' };
  getCookie.mockReturnValueOnce(cookie).mockReturnValueOnce(cookie);
  fetchMock.mockResolvedValueOnce(Response.json({
    accountId: patientId, patient: null, pharmacies: [{ id: patientId, name: 'Demo pharmacy' }],
    consent: false, keepPhotos: null, photoConsentId: null, fake: true,
  })).mockResolvedValueOnce(new Response(null, { status: 204 }));
  view.rerender(await ProfilePage(route));
  const button = screen.getByRole('button', { name: label });
  expect(button).toHaveProperty('type', 'submit');
  expect(button.closest('form')).toBeTruthy();
  sessionStorage.setItem('reflow-caregiver-invitation', 'a'.repeat(64));
  localStorage.setItem('reflow.tour.patient', 'complete');
  const postMessage = vi.fn((_message, [port]) => port.postMessage(true));
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true, value: { getRegistration: async () => ({ active: { postMessage } }) },
  });
  fireEvent.click(button);
  await waitFor(() => expect(redirect).toHaveBeenCalledWith('/' + lang));
  expect(sessionStorage.getItem('reflow-caregiver-invitation')).toBeNull();
  expect(localStorage.getItem('reflow.tour.patient')).toBe('complete');
  expect(postMessage).toHaveBeenCalledWith({ kind: 'bind-notifications', patientId: null }, expect.any(Array));
});

const accountPages = [
  { name: 'profile', page: ProfilePage, response: null },
  { name: 'console', page: ConsolePage, response: null },
  { name: 'monitor', page: MonitorPage, response: { id: patientId, role: 'caregiver', alerts: [] } },
  { name: 'reports', page: ReportsPage, response: null },
];

for (const { name, page, response } of accountPages) {
  test.each([
    { lang: 'en', label: 'Sign out' },
    { lang: 'ar', label: 'تسجيل الخروج' },
  ] as const)(`offers sign-out for the wrong account on ${name} in $lang`, async ({ lang, label }) => {
    getCookie.mockReturnValueOnce({ value: 'session-fixture' });
    fetchMock.mockResolvedValueOnce(Response.json(response));
    render(await page({ params: Promise.resolve({ lang }) }));
    const message = name === 'profile' ? 'onboarding.wrongAccount' : 'review.forbidden';
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain(renderTemplate(message, {}, lang));
    const button = screen.getByRole('button', { name: label });
    expect(button.closest('main')).toBeTruthy();
    expect(button).toHaveProperty('type', 'submit');
    if (name !== 'profile') expect(alert.nextElementSibling).toBe(button.closest('form'));
  });

  test(`hides sign-out on ${name} without a session or when the account cannot load`, async () => {
    const route = { params: Promise.resolve({ lang: 'en' }) };
    const view = render(await page(route));
    expect(screen.queryByRole('button', { name: 'Sign out' })).toBeNull();
    getCookie.mockReturnValueOnce({ value: 'session-fixture' });
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 503 }));
    view.rerender(await page(route));
    expect(screen.queryByRole('button', { name: 'Sign out' })).toBeNull();
  });
}

test.each([
  { name: 'monitor', page: MonitorPage, responses: [{ id: patientId, role: 'pharmacist', alerts: [] }, []] },
  { name: 'reports', page: ReportsPage, responses: [{
    metrics: { approvedPlans: 0, averageReviewMinutes: null, handledAlerts: 0 }, patients: [],
  }] },
])('keeps sign-out in the sidebar for a pharmacist on $name', async ({ page, responses }) => {
  getCookie.mockReturnValueOnce({ value: 'session-fixture' });
  for (const response of responses) fetchMock.mockResolvedValueOnce(Response.json(response));
  render(await page({ params: Promise.resolve({ lang: 'en' }) }));
  const button = screen.getByRole('button', { name: 'Sign out' });
  expect(button.closest('nav')).toBe(screen.getByRole('navigation'));
});

test('creates Auth and patient account rows before starting a session and redirecting to the profile', async () => {
  fetchMock
    .mockResolvedValueOnce(Response.json({ id: patientId }))
    .mockResolvedValueOnce(new Response(null, { status: 201 }))
    .mockResolvedValueOnce(Response.json({ access_token: 'session-fixture', expires_in: 3600 }))
    .mockResolvedValueOnce(Response.json({ role: 'patient', demo: null }));
  await signUpPatient('ar', null, credentials());
  expect(requestLog()).toEqual([
    { path: adminPath, method: 'POST', body: { email, password, email_confirm: true, app_metadata: { fake: true }, user_metadata: { fake: true } } },
    { path: appUserPath, method: 'POST', body: { id: patientId, role: 'patient', display_name: 'New Patient', fake: true } },
    { path: tokenPath, method: 'POST', body: { email, password } },
    { path: accountPath, method: 'POST', body: {} },
  ]);
  expect(fetchMock.mock.calls[0][1].headers).toEqual(expect.any(Headers));
  for (const [, init] of fetchMock.mock.calls.slice(0, 2)) {
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer ' + serviceKey);
  }
  expect(setCookie).toHaveBeenCalledWith('reflow-access-token', 'session-fixture', expect.objectContaining({ httpOnly: true }));
  expect(redirect).toHaveBeenCalledWith('/ar/profile');
});

test.each(['failed response', 'network failure'])('rolls back Auth creation after an app_users %s', async (failure) => {
  fetchMock.mockResolvedValueOnce(Response.json({ id: patientId }));
  if (failure === 'failed response') fetchMock.mockResolvedValueOnce(new Response(null, { status: 409 }));
  else fetchMock.mockRejectedValueOnce(new Error('Fixture network failure'));
  fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
  await expect(signUpPatient('en', null, credentials())).resolves.toEqual({ kind: 'unavailable' });
  expect(requestLog().map(({ path, method }) => [path, method])).toEqual([
    [adminPath, 'POST'], [appUserPath, 'POST'], [`${adminPath}/${patientId}`, 'DELETE'],
  ]);
  expect(new Headers(fetchMock.mock.lastCall?.[1].headers).get('apikey')).toBe(serviceKey);
  expect(setCookie).not.toHaveBeenCalled();
});

test.each([
  { code: 422, error_code: 'email_exists' }, { error_code: 'user_already_exists' },
  { code: 422, msg: 'A user with this email address has already been registered' },
])('maps a duplicate-email response to an email-exists result', async (body) => {
  fetchMock.mockResolvedValueOnce(Response.json(body, { status: 422 }));
  await expect(signUpPatient('en', null, credentials())).resolves.toEqual({ kind: 'email-exists' });
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(setCookie).not.toHaveBeenCalled();
});

test('rejects a short password before any network request', async () => {
  await expect(signUpPatient('en', null, credentials('short'))).resolves.toEqual({ kind: 'invalid', fields: ['password'] });
  expect(fetchMock).not.toHaveBeenCalled();
});

test.each(['en', 'ar'] as const)('shows the duplicate-email message and switches back to sign-in in %s', async (lang) => {
  const copy = onboardingCopy[lang];
  fetchMock.mockResolvedValueOnce(Response.json({ error_code: 'email_exists' }, { status: 422 }));
  render(await ProfilePage({ params: Promise.resolve({ lang }) }));
  const initialPath = window.location.pathname;
  fireEvent.click(screen.getByRole('button', { name: copy.createAccount }));
  fireEvent.change(screen.getByLabelText(copy.name), { target: { value: 'Patient' } });
  fireEvent.change(screen.getByLabelText(copy.email), { target: { value: email } });
  fireEvent.change(screen.getByLabelText(copy.password), { target: { value: password } });
  fireEvent.click(screen.getByRole('button', { name: copy.createAccount }));
  expect(await screen.findByText(copy.emailExists)).toBeTruthy();
  expect(screen.getByLabelText(copy.password)).toHaveProperty('value', '');
  fireEvent.click(screen.getByRole('button', { name: copy.signInAction }));
  expect(screen.getByLabelText(copy.email)).toHaveProperty('value', email);
  expect(screen.getByLabelText(copy.password)).toHaveProperty('value', '');
  expect(window.location.pathname).toBe(initialPath);
});

test.each(['en', 'ar'] as const)('warns against entering real health information before sign-up in %s', async (lang) => {
  const copy = onboardingCopy[lang];
  render(await ProfilePage({ params: Promise.resolve({ lang }) }));
  expect(screen.queryByText(copy.demoWarning)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: copy.createAccount }));
  expect(screen.getByText(copy.demoWarning)).toBeTruthy();
});

const surfaces = [
  { page: ProfilePage, role: 'patient', destination: '/profile', navigate: redirect },
  { page: ConsolePage, role: 'pharmacist', destination: '/console', navigate: redirect },
  { page: CaregiverPage, role: 'caregiver', destination: '/caregiver', navigate: revalidatePath },
  { page: DemoClockPage, role: 'pharmacist', destination: '/', navigate: redirect },
];

test.each(surfaces)('omits the $destination demo control when the server demo password is unset', async ({ page }) => {
  render(await page({ params: Promise.resolve({ lang: 'en' }) }));
  expect(screen.queryByRole('button', { name: 'Try the demo' })).toBeNull();
  expect(fetchMock).not.toHaveBeenCalled();
});

test('rejects a direct demo action call when the demo password is unset', async () => {
  expect(await signInDemoPatient('en')).toBe('onboarding.signInError');
  expect(fetchMock).not.toHaveBeenCalled();
});

test.each(surfaces)('starts a $role demo session and continues to $destination', async ({ page, role, destination, navigate }) => {
  vi.stubEnv('REFLOW_DEMO_PASSWORD', password);
  fetchMock.mockResolvedValueOnce(Response.json({ access_token: 'session-fixture', expires_in: 3600 }));
  fetchMock.mockResolvedValueOnce(Response.json({ role, demo: null }));
  const { container } = render(await page({ params: Promise.resolve({ lang: 'en' }) }));
  expect(screen.getByText('Demo data')).toBeTruthy();
  expect(container.innerHTML).not.toContain(password);
  fireEvent.click(screen.getByRole('button', { name: 'Try the demo' }));
  await waitFor(() => expect(navigate).toHaveBeenCalledWith(destination));
  expect(requestLog()).toEqual([
    { method: 'POST', path: tokenPath, body: { email: `${role}@reflow.test`, password } },
    { method: 'POST', path: accountPath, body: {} },
  ]);
  expect(setCookie).toHaveBeenCalledWith('reflow-access-token', 'session-fixture', expect.objectContaining({ httpOnly: true }));
});

test.each([['en', 'العربية', '/ar/profile?step=sign-up&language=ar'],
  ['ar', 'English', '/profile?step=sign-up&language=en']])('the language switch preserves sign-up in %s', async (lang, label, href) => {
  render(await ProfilePage({ params: Promise.resolve({ lang }), searchParams: Promise.resolve({ step: 'sign-up' }) }));
  expect(screen.getByRole('link', { name: label }).getAttribute('href')).toBe(href);
});
