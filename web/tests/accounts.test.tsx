// @vitest-environment jsdom
import type { ReactElement } from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import AccountPage from '../app/[lang]/account/page';
import AlertsPage from '../app/[lang]/alerts/page';
import CaregiverPage from '../app/[lang]/caregiver/page';
import AccessPage from '../app/[lang]/console/access/page';
import BandRecorderPage from '../app/[lang]/console/band/page';
import DemoClockPage from '../app/[lang]/console/demo/page';
import ConsolePage from '../app/[lang]/console/page';
import MonitorPage from '../app/[lang]/console/monitor/page';
import ReportsPage from '../app/[lang]/console/reports/page';
import DailyPage from '../app/[lang]/daily/page';
import DevicesPage from '../app/[lang]/devices/page';
import DraftPage from '../app/[lang]/draft/page';
import ForgotPasswordPage from '../app/[lang]/forgot-password/page';
import HealthPage from '../app/[lang]/health/page';
import Home from '../app/[lang]/page';
import PlanPage from '../app/[lang]/plan/page';
import ProfilePage from '../app/[lang]/profile/page';
import ResetPasswordPage from '../app/[lang]/reset-password/page';
import ScanPage from '../app/[lang]/scan/page';
import SignInPage from '../app/[lang]/sign-in/page';
import SignUpPage from '../app/[lang]/sign-up/page';
import { requestPasswordReset, resetPassword, signIn, signInDemo, signUp } from '../lib/accounts/actions';
import { decideRequest, savePharmacyPhone } from '../lib/accounts/access-actions';
import { accountCopy } from '../lib/accounts/copy';
import type { Role } from '../lib/accounts/roles';
import { changePassword, deleteAccount, renameAccount } from '../lib/accounts/settings';
import { signOut, switchCaregiverAccount } from '../lib/supabase/actions';

const { getCookie, setCookie, deleteCookie, redirect } = vi.hoisted(() => ({
  getCookie: vi.fn(), setCookie: vi.fn(), deleteCookie: vi.fn(), redirect: vi.fn(),
}));
vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: getCookie, set: setCookie, delete: deleteCookie }), headers: async () => new Headers(),
}));
vi.mock('next/navigation', async (importOriginal) => ({
  ...await importOriginal<typeof import('next/navigation')>(), redirect, useRouter: () => ({ refresh: vi.fn() }),
}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

const accountId = 'd0000000-0000-4000-8000-000000000004';
const password = 'fixture-password-42';
const serviceKey = 'test-service-role-key';
const email = 'someone@reflow.test';
const adminPath = '/auth/v1/admin/users';
const attemptPath = '/rest/v1/rpc/take_attempt';
const tokenPath = '/auth/v1/token?grant_type=password';
const accountPath = '/rest/v1/rpc/clock_account';
const appUserPath = '/rest/v1/app_users';
const logoutPath = '/auth/v1/logout?scope=local';
const waitingPath = '/rest/v1/rpc/pharmacist_request_waiting';
const detailsPath = '/rest/v1/rpc/my_account';
const userPath = '/auth/v1/user';
const session = { access_token: 'session-fixture', refresh_token: 'refresh-fixture', expires_in: 3600 };
const invitationKey = 'reflow-caregiver-invitation';
const languages = ['en', 'ar'] as const;

const fetchMock = vi.fn<(url: URL, init: RequestInit) => Promise<Response>>();
let answers: Record<string, () => Response | Promise<Response>>;

// Next's redirect() stops the page or action, so the mock has to stop it too.
class Redirected extends Error {
  constructor(readonly href: string) { super('redirect to ' + href); }
}
const sentTo = (work: Promise<unknown>) => work.then(
  () => 'no redirect', (error) => { if (error instanceof Redirected) return error.href; throw error; });

function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}

function requestLog() {
  return fetchMock.mock.calls.map(([url, init]) => ({
    path: url.pathname + url.search, method: init.method, body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined,
  }));
}

const cookiesSet = () => Object.fromEntries(setCookie.mock.calls.map(([name, value]) => [name, value]));
const asRole = (role: Role) => { answers[accountPath] = () => Response.json({ role, demo: null }); };
const signedIn = (role: Role) => { getCookie.mockImplementation((name) => name === 'reflow-access-token' ? { value: 'session-fixture' } : undefined); asRole(role); };

beforeEach(() => {
  vi.stubEnv('SUPABASE_URL', 'https://supabase.invalid');
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', serviceKey);
  vi.stubEnv('SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_test');
  vi.stubEnv('REFLOW_DEMO_PASSWORD', undefined);
  vi.stubEnv('REFLOW_PASSWORD_RESET_ORIGIN', undefined);
  vi.stubGlobal('fetch', fetchMock);
  vi.clearAllMocks();
  answers = { [attemptPath]: () => Response.json(true), [tokenPath]: () => Response.json(session), [logoutPath]: () => new Response(null, { status: 204 }) };
  fetchMock.mockReset().mockImplementation(async (url) => {
    const answer = answers[url.pathname + url.search];
    if (!answer) throw new Error('Unexpected request ' + url.pathname);
    return answer();
  });
  getCookie.mockReset();
  redirect.mockReset().mockImplementation((href) => { throw new Redirected(href); });
});

afterEach(() => {
  cleanup();
  sessionStorage.removeItem(invitationKey);
  localStorage.removeItem('reflow.tour.patient');
  Reflect.deleteProperty(navigator, 'serviceWorker');
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

test.each([
  ['patient', '/', '/ar'], ['caregiver', '/caregiver', '/ar/caregiver'],
  ['pharmacist', '/console', '/ar/console'], ['admin', '/console/access', '/ar/console/access'],
] as const)('the one sign-in form takes a %s to their own area', async (role, english, arabic) => {
  asRole(role);
  for (const [lang, home] of [['en', english], ['ar', arabic]] as const) {
    expect(await sentTo(signIn(lang, undefined, null, form({ email, password, keep: 'on' })))).toBe(home);
  }
  expect(requestLog().slice(0, 2)).toEqual([
    { path: tokenPath, method: 'POST', body: { email, password } }, { path: accountPath, method: 'POST', body: {} },
  ]);
  expect(cookiesSet()).toEqual({ 'reflow-access-token': 'session-fixture', 'reflow-refresh-token': 'refresh-fixture' });
  for (const [, , options] of setCookie.mock.calls) expect(options).toMatchObject({ httpOnly: true, sameSite: 'lax', path: '/' });
});

test.each([
  ['pharmacist', 'reports', '/ar/console/reports'], ['caregiver', 'alerts', '/ar/alerts'], ['patient', 'daily', '/ar/daily'],
  ['patient', 'console', '/ar'], ['pharmacist', 'plan', '/ar/console'], ['patient', 'demo', '/ar'],
  ['patient', 'https://example.com', '/ar'], ['patient', '//example.com', '/ar'], ['patient', 'constructor', '/ar'],
] as const)('a %s who came from "%s" lands on %s', async (role, next, landing) => {
  asRole(role);
  expect(await sentTo(signIn('ar', next, null, form({ email, password })))).toBe(landing);
});

test('without "Keep me signed in" no renewal token stays in the browser', async () => {
  asRole('patient');
  await sentTo(signIn('en', undefined, null, form({ email, password })));
  expect(cookiesSet()).toEqual({ 'reflow-access-token': 'session-fixture' });
  expect(deleteCookie).toHaveBeenCalledWith({ name: 'reflow-refresh-token', path: '/' });
});

test('an account without a role is signed out again and gets no session', async () => {
  answers[accountPath] = () => Response.json(null);
  for (const [waiting, kind] of [[false, 'unavailable'], [true, 'waiting']] as const) {
    answers[waitingPath] = () => Response.json(waiting);
    expect(await signIn('en', undefined, null, form({ email, password, keep: 'on' }))).toEqual({ kind });
    expect(requestLog().at(-1)?.path).toBe(logoutPath);
  }
  expect(setCookie).not.toHaveBeenCalled();
});

test.each(languages.flatMap((lang) => ([
  [400, 'wrongCredentials'], [429, 'tooManyAttempts'], [503, 'unavailable'],
] as const).map(([status, message]) => ({ lang, status, message }))))(
  'sign-in explains a $status answer in $lang and keeps what was typed', async ({ lang, status, message }) => {
    const copy = accountCopy[lang];
    answers[tokenPath] = () => new Response(null, { status });
    render(await SignInPage({ params: Promise.resolve({ lang }) }));
    const field = screen.getByLabelText(copy.password, { selector: 'input' });
    fireEvent.change(screen.getByLabelText(copy.email), { target: { value: email } });
    fireEvent.change(field, { target: { value: password } });
    fireEvent.click(screen.getByRole('button', { name: copy.showPassword }));
    expect(field).toHaveProperty('type', 'text');
    fireEvent.click(screen.getByRole('checkbox', { name: copy.keepSignedIn }));
    fireEvent.submit(field.closest('form')!);
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe(copy[message]);
    await waitFor(() => expect(document.activeElement).toBe(alert));
    expect(screen.getByLabelText(copy.email)).toHaveProperty('value', email);
    expect(field).toHaveProperty('value', password);
    expect(field).toHaveProperty('type', 'password');
    expect(screen.getByRole('checkbox', { name: copy.keepSignedIn })).toHaveProperty('checked', false);
  });

test('the sign-in page offers sign-up, keeps `next` in its links and skips a visitor who is signed in', async () => {
  const props = (next: string) => ({ params: Promise.resolve({ lang: 'en' }), searchParams: Promise.resolve({ next }) });
  render(await SignInPage(props('reports')));
  expect(screen.getByRole('link', { name: 'Create an account' }).getAttribute('href')).toBe('/sign-up?next=reports');
  expect(screen.getByRole('link', { name: 'العربية' }).getAttribute('href')).toBe('/ar/sign-in?next=reports&language=ar');
  signedIn('pharmacist');
  expect(await sentTo(SignInPage(props('reports')))).toBe('/console/reports');
  expect(await sentTo(SignUpPage(props('plan')))).toBe('/console');
});

const demoButtons = languages.flatMap((lang) => (['patient', 'caregiver', 'pharmacist'] as const).map((role) => ({ lang, role })));
test.each(demoButtons)('the $role demo button signs in without showing the password in $lang', async ({ lang, role }) => {
  vi.stubEnv('REFLOW_DEMO_PASSWORD', password);
  asRole(role);
  redirect.mockImplementation(() => undefined);
  const { container } = render(await SignInPage({ params: Promise.resolve({ lang }) }));
  expect(container.innerHTML).not.toContain(password);
  fireEvent.click(screen.getByRole('button', { name: accountCopy[lang].demoRoles[role] }));
  const home = { patient: '', caregiver: '/caregiver', pharmacist: '/console' }[role];
  await waitFor(() => expect(redirect).toHaveBeenCalledWith((lang === 'ar' ? '/ar' : '') + home || '/'));
  expect(requestLog()[0]).toEqual({ method: 'POST', path: tokenPath, body: { email: role + '@reflow.test', password } });
});

test('without a demo password no page offers the demo and the action refuses it', async () => {
  for (const page of [SignInPage, CaregiverPage]) {
    render(await page({ params: Promise.resolve({ lang: 'en' }) }));
    expect(screen.queryByRole('heading', { name: 'Try the demo' })).toBeNull();
    cleanup();
  }
  expect(await signInDemo('en', undefined, null, form({ role: 'patient' }))).toEqual({ kind: 'unavailable' });
  vi.stubEnv('REFLOW_DEMO_PASSWORD', password);
  expect(await signInDemo('en', undefined, null, form({ role: 'admin' }))).toEqual({ kind: 'unavailable' });
  expect(fetchMock).not.toHaveBeenCalled();
});

type Page = (props: { params: Promise<{ lang: string }> }) => ReactElement | Promise<ReactElement>;
const protectedPages: [string, Page, Role, Role[]][] = [
  ['plan', PlanPage, 'patient', ['pharmacist', 'caregiver']], ['daily', DailyPage, 'patient', ['pharmacist', 'caregiver']],
  ['scan', ScanPage, 'patient', ['pharmacist']], ['health', HealthPage, 'patient', ['caregiver']],
  ['draft', DraftPage, 'patient', ['pharmacist']], ['profile', ProfilePage, 'patient', ['pharmacist', 'caregiver']],
  ['account', AccountPage, 'patient', []], ['access', AccessPage, 'admin', ['patient', 'caregiver', 'pharmacist']],
  ['devices', DevicesPage, 'patient', ['pharmacist']], ['alerts', AlertsPage, 'patient', ['pharmacist']],
  ['console', ConsolePage, 'pharmacist', ['patient', 'caregiver', 'admin']], ['monitor', MonitorPage, 'pharmacist', ['patient', 'caregiver']],
  ['reports', ReportsPage, 'pharmacist', ['patient', 'caregiver']], ['band', BandRecorderPage, 'pharmacist', ['patient', 'caregiver']],
];
const homes = { patient: '/ar', caregiver: '/ar/caregiver', pharmacist: '/ar/console', admin: '/ar/console/access' };

test.each(protectedPages)('/%s sends a signed-out visitor to sign in and a wrong role home', async (key, page, _role, others) => {
  const props = { params: Promise.resolve({ lang: 'ar' }) };
  expect(await sentTo(Promise.resolve(page(props)))).toBe('/ar/sign-in?next=' + key);
  for (const role of others) {
    signedIn(role);
    fetchMock.mockImplementation(async (url) => {
      if (url.pathname === accountPath) return Response.json({ role, demo: null });
      if (url.pathname.endsWith('monitor_viewer')) return Response.json({ id: accountId, role, alerts: [] });
      return Response.json(null);
    });
    expect(await sentTo(Promise.resolve(page(props))), role).toBe(homes[role]);
  }
});

test.each(protectedPages.filter(([key]) => key !== 'devices' && key !== 'band'))(
  '/%s says that it could not load during an outage and does not sign anyone out', async (_key, page, role) => {
    signedIn(role);
    fetchMock.mockResolvedValue(new Response(null, { status: 503 }));
    render(await page({ params: Promise.resolve({ lang: 'en' }) }));
    expect(screen.getByRole('main').textContent).toMatch(/couldn.t|could not|can.t|unavailable|try again/i);
    expect(redirect).not.toHaveBeenCalled();
    expect(deleteCookie).not.toHaveBeenCalled();
  });

test('Home welcomes a signed-out visitor and sends another role to their own area', async () => {
  render(await Home({ params: Promise.resolve({ lang: 'en' }) }));
  expect(screen.getAllByRole('link', { name: 'Sign in' })[0].getAttribute('href')).toBe('/sign-in');
  cleanup();
  signedIn('pharmacist');
  fetchMock.mockImplementation(async (url) => Response.json(url.pathname === accountPath ? { role: 'pharmacist', demo: null } : null));
  expect(await sentTo(Home({ params: Promise.resolve({ lang: 'en' }) }))).toBe('/console');
});

test('the demo clock asks for sign-in and stays hidden from everyone but an admin', async () => {
  const props = { params: Promise.resolve({ lang: 'en' }) };
  expect(await sentTo(DemoClockPage(props))).toBe('/sign-in?next=demo');
  signedIn('pharmacist');
  expect(await sentTo(DemoClockPage(props))).toBe('/console');
});

test('the old sign-up address leads to the new page', async () => {
  const props = (lang: string) => ({ params: Promise.resolve({ lang }), searchParams: Promise.resolve({ step: 'sign-up' }) });
  expect(await sentTo(ProfilePage(props('en')))).toBe('/sign-up');
  expect(await sentTo(ProfilePage(props('ar')))).toBe('/ar/sign-up');
});

test.each(['en', 'ar'])('revokes the current session and signs out to /%s', async (lang) => {
  signedIn('patient');
  expect(await sentTo(signOut(lang))).toBe('/' + lang);
  expect(requestLog()).toEqual([{ path: logoutPath, method: 'POST', body: {} }]);
  expect(new Headers(fetchMock.mock.calls[0][1].headers).get('Authorization')).toBe('Bearer session-fixture');
  for (const name of ['reflow-access-token', 'reflow-refresh-token']) expect(deleteCookie).toHaveBeenCalledWith({ name, path: '/' });
});

test.each(['HTTP error', 'timeout', 'missing cookie'])('still signs out after a %s', async (failure) => {
  if (failure !== 'missing cookie') signedIn('patient');
  if (failure === 'HTTP error') answers[logoutPath] = () => new Response(null, { status: 503 });
  if (failure === 'timeout') answers[logoutPath] = () => Promise.reject(new DOMException('Timed out', 'TimeoutError'));
  expect(await sentTo(signOut('ar'))).toBe('/ar');
  expect(fetchMock).toHaveBeenCalledTimes(failure === 'missing cookie' ? 0 : 1);
  for (const name of ['reflow-access-token', 'reflow-refresh-token']) expect(deleteCookie).toHaveBeenCalledWith({ name, path: '/' });
});

const patientAccount = {
  accountId, patient: null, pharmacies: [{ id: accountId, name: 'Demo pharmacy' }],
  consent: false, keepPhotos: null, photoConsentId: null, fake: true,
};

test.each([
  { lang: 'en', label: 'Sign out' },
  { lang: 'ar', label: 'تسجيل الخروج' },
])('sign-out on the profile forgets the invitation and the notifications in $lang', async ({ lang, label }) => {
  signedIn('patient');
  redirect.mockImplementation(() => undefined);
  answers['/rest/v1/rpc/patient_onboarding'] = () => Response.json(patientAccount);
  render(await ProfilePage({ params: Promise.resolve({ lang }) }));
  const button = screen.getByRole('button', { name: label });
  sessionStorage.setItem(invitationKey, 'a'.repeat(64));
  localStorage.setItem('reflow.tour.patient', 'complete');
  const postMessage = vi.fn((_message, [port]) => port.postMessage(true));
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true, value: { getRegistration: async () => ({ active: { postMessage } }) },
  });
  fireEvent.click(button);
  await waitFor(() => expect(redirect).toHaveBeenCalledWith('/' + lang));
  expect(sessionStorage.getItem(invitationKey)).toBeNull();
  expect(localStorage.getItem('reflow.tour.patient')).toBe('complete');
  expect(postMessage).toHaveBeenCalledWith({ kind: 'bind-notifications', patientId: null }, expect.any(Array));
});

test('an invitation opened by a pharmacist stays on the page with a way to switch account', async () => {
  signedIn('pharmacist');
  answers['/rest/v1/rpc/caregiver_context'] = () => Response.json(null);
  history.replaceState(null, '', '/caregiver#invite=' + 'a'.repeat(64));
  render(await CaregiverPage({ params: Promise.resolve({ lang: 'en' }) }));
  expect(await screen.findByText('You received an invitation')).toBeTruthy();
  expect(sessionStorage.getItem(invitationKey)).toBe('a'.repeat(64));
  expect(screen.getByRole('button', { name: accountCopy.en.switchAccount })).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Back to home' }).getAttribute('href')).toBe('/console');
});

test('a patient who opens an invitation can switch account without losing it', async () => {
  signedIn('patient');
  redirect.mockImplementation(() => undefined);
  sessionStorage.setItem(invitationKey, 'a'.repeat(64));
  answers['/rest/v1/rpc/caregiver_context'] = () => Response.json({ id: accountId, name: 'Abu Khalid', role: 'patient', links: [], patients: [] });
  render(await CaregiverPage({ params: Promise.resolve({ lang: 'en' }) }));
  fireEvent.click(await screen.findByRole('button', { name: accountCopy.en.switchAccount }));
  await waitFor(() => expect(redirect).toHaveBeenCalledWith('/caregiver'));
  expect(sessionStorage.getItem(invitationKey)).toBe('a'.repeat(64));
  expect(requestLog().at(-1)?.path).toBe(logoutPath);
  redirect.mockImplementation((href) => { throw new Redirected(href); });
  expect(await sentTo(switchCaregiverAccount('ar'))).toBe('/ar/caregiver');
});

test.each([
  { name: 'monitor', page: MonitorPage, responses: [{ id: accountId, role: 'pharmacist', alerts: [] }, []] },
  { name: 'reports', page: ReportsPage, responses: [{
    metrics: { approvedPlans: 0, averageReviewMinutes: null, handledAlerts: 0 }, patients: [],
  }] },
])('keeps sign-out in the sidebar for a pharmacist on $name', async ({ page, responses }) => {
  signedIn('pharmacist');
  for (const response of responses) fetchMock.mockResolvedValueOnce(Response.json(response));
  render(await page({ params: Promise.resolve({ lang: 'en' }) }));
  expect(within(screen.getByRole('navigation', { name: /Console navigation|لوحة التحكم/ })).getByRole('button', { name: 'Sign out' })).toBeTruthy();
});

const newPatient = (value = password) => form({ name: ' New Patient ', email, password: value, role: 'patient' });

test('creates Auth and patient account rows before starting a session and redirecting to the profile', async () => {
  asRole('patient');
  answers[adminPath] = () => Response.json({ id: accountId });
  answers[appUserPath] = () => new Response(null, { status: 201 });
  expect(await sentTo(signUp('ar', undefined, null, newPatient()))).toBe('/ar/profile');
  expect(requestLog()).toEqual([
    { path: attemptPath, method: 'POST', body: { email_key: expect.any(String), address_key: expect.any(String) } },
    { path: adminPath, method: 'POST', body: { email, password, email_confirm: true, app_metadata: { fake: true }, user_metadata: { fake: true } } },
    { path: appUserPath, method: 'POST', body: { id: accountId, role: 'patient', display_name: 'New Patient', fake: true } },
    { path: tokenPath, method: 'POST', body: { email, password } },
    { path: accountPath, method: 'POST', body: {} },
  ]);
  for (const [, init] of fetchMock.mock.calls.slice(0, 3)) {
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer ' + serviceKey);
  }
  expect(cookiesSet()).toHaveProperty('reflow-access-token', 'session-fixture');
});

test.each(['failed response', 'network failure'])('rolls back Auth creation after an app_users %s', async (failure) => {
  answers[adminPath] = () => Response.json({ id: accountId });
  answers[appUserPath] = () => failure === 'failed response' ? new Response(null, { status: 409 }) : Promise.reject(new Error('Fixture network failure'));
  answers[`${adminPath}/${accountId}`] = () => new Response(null, { status: 204 });
  await expect(signUp('en', undefined, null, newPatient())).resolves.toEqual({ kind: 'unavailable' });
  expect(requestLog().map(({ path, method }) => [path, method])).toEqual([
    [attemptPath, 'POST'], [adminPath, 'POST'], [appUserPath, 'POST'], [`${adminPath}/${accountId}`, 'DELETE'],
  ]);
  expect(new Headers(fetchMock.mock.lastCall?.[1].headers).get('apikey')).toBe(serviceKey);
  expect(setCookie).not.toHaveBeenCalled();
});

test.each([
  { code: 422, error_code: 'email_exists' }, { error_code: 'user_already_exists' },
  { code: 422, msg: 'A user with this email address has already been registered' },
])('maps a duplicate-email response to an email-exists result', async (body) => {
  answers[adminPath] = () => Response.json(body, { status: 422 });
  await expect(signUp('en', undefined, null, newPatient())).resolves.toEqual({ kind: 'email-exists' });
  expect(fetchMock).toHaveBeenCalledTimes(2);
  expect(setCookie).not.toHaveBeenCalled();
});

test('rejects a short password before any network request', async () => {
  await expect(signUp('en', undefined, null, newPatient('short'))).resolves.toEqual({ kind: 'invalid', fields: ['password'] });
  expect(fetchMock).not.toHaveBeenCalled();
});

test.each(languages)('sign-up warns about real health data and leads a known email to sign-in in %s', async (lang) => {
  const copy = accountCopy[lang];
  answers[adminPath] = () => Response.json({ error_code: 'email_exists' }, { status: 422 });
  render(await SignUpPage({ params: Promise.resolve({ lang }) }));
  expect(screen.getByText(copy.demoWarning)).toBeTruthy();
  fireEvent.change(screen.getByLabelText(copy.name), { target: { value: 'Patient' } });
  fireEvent.change(screen.getByLabelText(copy.email), { target: { value: email } });
  fireEvent.change(screen.getByLabelText(copy.password, { selector: 'input' }), { target: { value: password } });
  fireEvent.click(screen.getByRole('button', { name: copy.createAccount }));
  const alert = await screen.findByRole('alert');
  expect(alert.textContent).toContain(copy.emailExists);
  expect(within(alert).getByRole('link', { name: copy.signIn }).getAttribute('href')).toBe(lang === 'ar' ? '/ar/sign-in' : '/sign-in');
  expect(screen.getByLabelText(copy.email)).toHaveProperty('value', email);
  expect(screen.getByLabelText(copy.password, { selector: 'input' })).toHaveProperty('value', password);
});

test('sign-up says when there were too many attempts', async () => {
  answers[attemptPath] = () => Response.json(false);
  render(await SignUpPage({ params: Promise.resolve({ lang: 'en' }) }));
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Patient' } });
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: email } });
  fireEvent.change(screen.getByLabelText('Password', { selector: 'input' }), { target: { value: password } });
  fireEvent.click(screen.getByRole('button', { name: accountCopy.en.createAccount }));
  expect((await screen.findByRole('alert')).textContent).toBe(accountCopy.en.tooManyAttempts);
});

test.each([
  ['caregiver', 'caregiver', '/ar/caregiver'], ['caregiver', undefined, '/ar/caregiver'], ['patient', 'caregiver', '/ar/profile'],
] as const)('a new %s who came from "%s" lands on %s', async (role, next, landing) => {
  asRole(role);
  answers[adminPath] = () => Response.json({ id: accountId });
  answers[appUserPath] = () => new Response(null, { status: 201 });
  expect(await sentTo(signUp('ar', next, null, form({ name: 'New', email, password, role })))).toBe(landing);
  expect(requestLog()[2].body).toMatchObject({ role });
});

test.each(['admin', 'constructor', ''])('sign-up refuses the role "%s" before any network request', async (role) => {
  expect(await signUp('en', undefined, null, form({ name: 'New', email, password, role }))).toEqual({ kind: 'unavailable' });
  expect(fetchMock).not.toHaveBeenCalled();
});

test('a pharmacist sign-up sends a request and opens no session', async () => {
  const requestPath = '/rest/v1/rpc/request_pharmacist_access';
  answers[adminPath] = () => Response.json({ id: accountId });
  answers[requestPath] = () => new Response(null, { status: 204 });
  const typed = { name: 'Sara', email, password, role: 'pharmacist', workplace: ' Clinic ', licence: 'QA-1' };
  expect(await signUp('en', undefined, null, form({ ...typed, licence: ' ' }))).toEqual({ kind: 'invalid', fields: ['licence'] });
  expect(await signUp('en', undefined, null, form(typed))).toEqual({ kind: 'requested' });
  expect(requestLog().map(({ path }) => path)).toEqual([attemptPath, adminPath, requestPath]);
  expect(requestLog()[2].body).toEqual({ account: accountId, name: 'Sara', workplace: 'Clinic', licence: 'QA-1' });
  expect(setCookie).not.toHaveBeenCalled();
});

test.each(languages)('the sign-up page asks a pharmacist for the workplace and the licence in %s', async (lang) => {
  const copy = accountCopy[lang];
  answers[adminPath] = () => Response.json({ id: accountId });
  answers['/rest/v1/rpc/request_pharmacist_access'] = () => new Response(null, { status: 204 });
  render(await SignUpPage({ params: Promise.resolve({ lang }), searchParams: Promise.resolve({ as: 'caregiver', next: 'caregiver' }) }));
  expect(screen.getByRole('radio', { name: new RegExp(copy.roles.caregiver[0]) })).toHaveProperty('checked', true);
  expect(screen.queryByLabelText(copy.licence)).toBeNull();
  fireEvent.click(screen.getByRole('radio', { name: new RegExp(copy.roles.pharmacist[1]) }));
  for (const [label, value] of [[copy.name, 'Sara'], [copy.workplace, 'Clinic'], [copy.licence, 'QA-1'], [copy.email, email]]) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  }
  fireEvent.change(screen.getByLabelText(copy.password, { selector: 'input' }), { target: { value: password } });
  fireEvent.click(screen.getByRole('button', { name: copy.sendRequest }));
  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('heading', { name: copy.requestedTitle })));
});

const details = (role: Role = 'patient', demo = false) => Response.json({ id: accountId, role, name: 'Someone', email, demo });
const signedInTo = (role: Role, demo = false) => { signedIn(role); answers[detailsPath] = () => details(role, demo); };

test('the forgot-password link shows only when the reset address is set', async () => {
  const props = { params: Promise.resolve({ lang: 'ar' }) };
  render(await SignInPage(props));
  expect(screen.queryByRole('link', { name: accountCopy.ar.forgotPassword })).toBeNull();
  expect(await sentTo(ForgotPasswordPage(props))).toBe('/ar/sign-in');
  expect(await requestPasswordReset('ar', null, form({ email }))).toEqual({ kind: 'unavailable' });
  expect(fetchMock).not.toHaveBeenCalled();
  cleanup();
  vi.stubEnv('REFLOW_PASSWORD_RESET_ORIGIN', 'https://reflow.example/ignored');
  render(await SignInPage(props));
  expect(screen.getByRole('link', { name: accountCopy.ar.forgotPassword }).getAttribute('href')).toBe('/ar/forgot-password');
  const recoverPath = '/auth/v1/recover?redirect_to=' + encodeURIComponent('https://reflow.example/ar/reset-password');
  for (const [status, kind] of [[200, 'sent'], [429, 'sent'], [500, 'unavailable']] as const) {
    answers[recoverPath] = () => Response.json({}, { status });
    expect(await requestPasswordReset('ar', null, form({ email }))).toEqual({ kind });
  }
  expect(await requestPasswordReset('ar', null, form({ email: 'nobody' }))).toEqual({ kind: 'invalid' });
});

test('a reset link sets the new password once and leaves the address bar', async () => {
  redirect.mockImplementation(() => undefined);
  answers[detailsPath] = () => details();
  answers[userPath] = () => Response.json({});
  history.replaceState(null, '', '/reset-password#access_token=recovery-token&type=recovery');
  render(await ResetPasswordPage({ params: Promise.resolve({ lang: 'en' }) }));
  fireEvent.change(await screen.findByLabelText('New password', { selector: 'input' }), { target: { value: password } });
  expect(location.hash).toBe('');
  fireEvent.click(screen.getByRole('button', { name: 'Save new password' }));
  await waitFor(() => expect(redirect).toHaveBeenCalledWith('/sign-in?notice=password-changed'));
  expect(requestLog()).toEqual([
    { path: detailsPath, method: 'POST', body: {} }, { path: userPath, method: 'PUT', body: { password } }, { path: logoutPath, method: 'POST', body: {} },
  ]);
  expect(new Headers(fetchMock.mock.calls[1][1].headers).get('Authorization')).toBe('Bearer recovery-token');
  expect(setCookie).not.toHaveBeenCalled();
});

test('a pharmacist who waits for approval can reset a forgotten password', async () => {
  answers[detailsPath] = () => Response.json(null);
  answers[userPath] = () => Response.json({});
  expect(await sentTo(resetPassword('en', 'waiting', null, form({ password })))).toBe('/sign-in?notice=password-changed');
});

test('a reset link that expired, or one for a demo account, changes nothing', async () => {
  answers[detailsPath] = () => details('patient', true);
  expect(await resetPassword('en', 'demo', null, form({ password }))).toEqual({ kind: 'demo' });
  expect(requestLog().some(({ path }) => path === userPath)).toBe(false);
  answers[detailsPath] = () => new Response(null, { status: 401 });
  answers[userPath] = () => new Response(null, { status: 403 });
  expect(await resetPassword('en', 'old', null, form({ password }))).toEqual({ kind: 'expired' });
  render(await ResetPasswordPage({ params: Promise.resolve({ lang: 'en' }) }));
  expect((await screen.findByRole('alert')).textContent).toBe(accountCopy.en.resetExpired);
});

test('changing the password asks for the current one and keeps this device signed in', async () => {
  signedInTo('patient');
  answers[userPath] = () => Response.json({});
  answers[tokenPath] = () => new Response(null, { status: 400 });
  const typed = form({ password: 'wrong', newPassword: 'another-password' });
  expect(await changePassword(null, typed)).toEqual({ kind: 'wrong-credentials' });
  expect(requestLog().some(({ path }) => path === userPath)).toBe(false);
  answers[tokenPath] = () => Response.json({ ...session, access_token: 'fresh-session' });
  expect(await changePassword(null, typed)).toEqual({ kind: 'saved' });
  expect(requestLog().at(-1)).toEqual({ path: userPath, method: 'PUT', body: { password: 'another-password' } });
  expect(cookiesSet()).toEqual({ 'reflow-access-token': 'fresh-session' });
  expect(await changePassword(null, form({ password, newPassword: 'short' }))).toEqual({ kind: 'invalid' });
});

test('a demo account cannot change its name or password and cannot be deleted', async () => {
  signedInTo('patient', true);
  answers['/rest/v1/rpc/rename_account'] = () => Response.json(false);
  render(await AccountPage({ params: Promise.resolve({ lang: 'en' }) }));
  expect(screen.getByText(accountCopy.en.demoSettings)).toBeTruthy();
  for (const label of ['Your name', 'Current password']) expect(screen.queryByLabelText(label)).toBeNull();
  expect(screen.queryByText('Delete account')).toBeNull();
  fetchMock.mockClear();
  expect(await renameAccount(null, form({ name: 'Changed' }))).toEqual({ kind: 'demo' });
  expect(await changePassword(null, form({ password, newPassword: 'another-password' }))).toEqual({ kind: 'demo' });
  expect(await deleteAccount('en', null, form({ password, understood: 'on' }))).toEqual({ kind: 'demo' });
  expect(new Set(requestLog().map(({ path }) => path))).toEqual(new Set(['/rest/v1/rpc/rename_account', detailsPath]));
});

const photosPath = '/rest/v1/rpc/account_photos', storagePath = '/storage/v1/object/box-photos', deletePath = '/rest/v1/rpc/delete_account';

test('deleting an account removes the photos first and then signs out', async () => {
  signedInTo('patient');
  answers[photosPath] = () => Response.json([accountId + '/box.jpg']);
  answers[storagePath] = () => Response.json([]);
  answers[deletePath] = () => Response.json(true);
  expect(await deleteAccount('ar', null, form({ password }))).toEqual({ kind: 'invalid' });
  expect(fetchMock).not.toHaveBeenCalled();
  expect(await sentTo(deleteAccount('ar', null, form({ password, understood: 'on' })))).toBe('/ar/sign-in?notice=account-deleted');
  expect(requestLog().slice(2)).toEqual([
    { path: photosPath, method: 'POST', body: { account: accountId } },
    { path: storagePath, method: 'DELETE', body: { prefixes: [accountId + '/box.jpg'] } },
    { path: deletePath, method: 'POST', body: { account: accountId } },
  ]);
  for (const name of ['reflow-access-token', 'reflow-refresh-token']) expect(deleteCookie).toHaveBeenCalledWith({ name, path: '/' });
});

test.each([['photos', storagePath], ['records', deletePath]])('a failed deletion of the %s keeps the person signed in', async (_name, failing) => {
  signedInTo('caregiver');
  answers[photosPath] = () => Response.json([accountId + '/box.jpg']);
  answers[storagePath] = () => Response.json([]);
  answers[deletePath] = () => Response.json(true);
  answers[failing] = () => new Response(null, { status: 500 });
  expect(await deleteAccount('en', null, form({ password, understood: 'on' }))).toEqual({ kind: 'unavailable' });
  expect(deleteCookie).not.toHaveBeenCalled();
  expect(requestLog().at(-1)?.path).toBe(logoutPath);
});

test('the sign-in page says what just happened, from a fixed list', async () => {
  const page = async (notice: string) => render(await SignInPage({ params: Promise.resolve({ lang: 'en' }), searchParams: Promise.resolve({ notice }) }));
  sessionStorage.setItem(invitationKey, 'a'.repeat(64));
  await page('account-deleted');
  expect(sessionStorage.getItem(invitationKey)).toBeNull();
  expect(screen.getByRole('status').textContent).toBe(accountCopy.en.notices['account-deleted']);
  cleanup();
  await page('<b>anything</b>');
  expect(screen.queryByRole('status')).toBeNull();
});

const requestId = '20000000-0000-4000-8000-000000000001';
const pharmacyId = '10000000-0000-4000-8000-000000000001';
const waitingRequests = [{ id: requestId, name: 'Sara', email, workplace: 'Clinic', licence: 'QA-1', requestedAt: '2026-12-20T08:00:00+00:00' }];

test('an admin approves or rejects a pharmacist and sets the pharmacy phone', async () => {
  signedIn('admin');
  answers['/rest/v1/rpc/admin_pharmacist_requests'] = () => Response.json(waitingRequests);
  answers['/rest/v1/rpc/admin_pharmacies'] = () => Response.json([{ id: pharmacyId, name: 'Main pharmacy', phone: null }]);
  answers['/rest/v1/rpc/approve_pharmacist'] = () => Response.json(true);
  answers['/rest/v1/rpc/set_pharmacy_phone'] = () => Response.json(true);
  answers[`${adminPath}/${requestId}`] = () => Response.json({});
  render(await AccessPage({ params: Promise.resolve({ lang: 'en' }) }));
  for (const text of ['Sara', 'Clinic', 'QA-1', email]) expect(screen.getByText(text)).toBeTruthy();
  const menu = within(screen.getByRole('navigation', { name: 'Console navigation' }));
  expect(menu.getAllByRole('link').map(({ textContent }) => textContent)).toEqual(['Pharmacist access', 'Demo clock', 'Account']);
  fetchMock.mockClear();
  fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
  await waitFor(() => expect(requestLog()).toEqual([
    { path: '/rest/v1/rpc/approve_pharmacist', method: 'POST', body: { request: requestId, pharmacy: pharmacyId } }]));
  expect(await decideRequest(requestId, null, form({ decision: 'reject' }))).toEqual({ kind: 'saved' });
  expect(requestLog().at(-1)).toMatchObject({ path: `${adminPath}/${requestId}`, method: 'DELETE' });
  expect(await savePharmacyPhone(pharmacyId, null, form({ phone: '+٩٧٤ 4400-0000' }))).toEqual({ kind: 'saved' });
  expect(requestLog().at(-1)?.body).toEqual({ pharmacy: pharmacyId, new_phone: '+97444000000' });
  expect(await savePharmacyPhone(pharmacyId, null, form({ phone: 'call me' }))).toEqual({ kind: 'invalid' });
});

test('only an admin can remove a login by rejecting it', async () => {
  signedIn('pharmacist');
  answers['/rest/v1/rpc/admin_pharmacist_requests'] = () => Response.json(null);
  expect(await decideRequest(requestId, null, form({ decision: 'reject' }))).toEqual({ kind: 'unavailable' });
  signedIn('admin');
  answers['/rest/v1/rpc/admin_pharmacist_requests'] = () => Response.json(waitingRequests);
  expect(await decideRequest(accountId, null, form({ decision: 'reject' }))).toEqual({ kind: 'unavailable' });
  expect(requestLog().every(({ method }) => method === 'POST')).toBe(true);
});
