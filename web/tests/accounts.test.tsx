// @vitest-environment jsdom
import type { ReactElement } from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import AlertsPage from '../app/[lang]/alerts/page';
import CaregiverPage from '../app/[lang]/caregiver/page';
import BandRecorderPage from '../app/[lang]/console/band/page';
import DemoClockPage from '../app/[lang]/console/demo/page';
import ConsolePage from '../app/[lang]/console/page';
import MonitorPage from '../app/[lang]/console/monitor/page';
import ReportsPage from '../app/[lang]/console/reports/page';
import DailyPage from '../app/[lang]/daily/page';
import DevicesPage from '../app/[lang]/devices/page';
import DraftPage from '../app/[lang]/draft/page';
import HealthPage from '../app/[lang]/health/page';
import Home from '../app/[lang]/page';
import PlanPage from '../app/[lang]/plan/page';
import ProfilePage from '../app/[lang]/profile/page';
import ScanPage from '../app/[lang]/scan/page';
import SignInPage from '../app/[lang]/sign-in/page';
import SignUpPage from '../app/[lang]/sign-up/page';
import { signIn, signInDemo, signUpPatient } from '../lib/accounts/actions';
import { accountCopy } from '../lib/accounts/copy';
import type { Role } from '../lib/accounts/roles';
import { signOut, switchCaregiverAccount } from '../lib/supabase/actions';

const { getCookie, setCookie, deleteCookie, redirect } = vi.hoisted(() => ({
  getCookie: vi.fn(), setCookie: vi.fn(), deleteCookie: vi.fn(), redirect: vi.fn(),
}));
vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: getCookie, set: setCookie, delete: deleteCookie }) }));
vi.mock('next/navigation', async (importOriginal) => ({
  ...await importOriginal<typeof import('next/navigation')>(), redirect, useRouter: () => ({ refresh: vi.fn() }),
}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

const accountId = 'd0000000-0000-4000-8000-000000000004';
const password = 'fixture-password-42';
const serviceKey = 'test-service-role-key';
const email = 'someone@reflow.test';
const adminPath = '/auth/v1/admin/users';
const tokenPath = '/auth/v1/token?grant_type=password';
const accountPath = '/rest/v1/rpc/clock_account';
const appUserPath = '/rest/v1/app_users';
const logoutPath = '/auth/v1/logout?scope=local';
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
  vi.stubGlobal('fetch', fetchMock);
  vi.clearAllMocks();
  answers = { [tokenPath]: () => Response.json(session), [logoutPath]: () => new Response(null, { status: 204 }) };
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
  ['pharmacist', '/console', '/ar/console'], ['admin', '/console/demo', '/ar/console/demo'],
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
  expect(await signIn('en', undefined, null, form({ email, password, keep: 'on' }))).toEqual({ kind: 'unavailable' });
  expect(requestLog().at(-1)?.path).toBe(logoutPath);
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
  ['devices', DevicesPage, 'patient', ['pharmacist']], ['alerts', AlertsPage, 'patient', ['pharmacist']],
  ['console', ConsolePage, 'pharmacist', ['patient', 'caregiver', 'admin']], ['monitor', MonitorPage, 'pharmacist', ['patient', 'caregiver']],
  ['reports', ReportsPage, 'pharmacist', ['patient', 'caregiver']], ['band', BandRecorderPage, 'pharmacist', ['patient', 'caregiver']],
];
const homes = { patient: '/ar', caregiver: '/ar/caregiver', pharmacist: '/ar/console', admin: '/ar/console/demo' };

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
  await expect(DemoClockPage(props)).rejects.toThrow('NEXT_HTTP_ERROR_FALLBACK;404');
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

test('a pharmacist on the caregiver page goes to the console', async () => {
  signedIn('pharmacist');
  answers['/rest/v1/rpc/caregiver_context'] = () => Response.json(null);
  expect(await sentTo(CaregiverPage({ params: Promise.resolve({ lang: 'en' }) }))).toBe('/console');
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
  expect(within(screen.getByRole('navigation')).getByRole('button', { name: 'Sign out' })).toBeTruthy();
});

const newPatient = (value = password) => form({ name: ' New Patient ', email, password: value, role: 'pharmacist' });

test('creates Auth and patient account rows before starting a session and redirecting to the profile', async () => {
  asRole('patient');
  answers[adminPath] = () => Response.json({ id: accountId });
  answers[appUserPath] = () => new Response(null, { status: 201 });
  expect(await sentTo(signUpPatient('ar', null, newPatient()))).toBe('/ar/profile');
  expect(requestLog()).toEqual([
    { path: adminPath, method: 'POST', body: { email, password, email_confirm: true, app_metadata: { fake: true }, user_metadata: { fake: true } } },
    { path: appUserPath, method: 'POST', body: { id: accountId, role: 'patient', display_name: 'New Patient', fake: true } },
    { path: tokenPath, method: 'POST', body: { email, password } },
    { path: accountPath, method: 'POST', body: {} },
  ]);
  for (const [, init] of fetchMock.mock.calls.slice(0, 2)) {
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer ' + serviceKey);
  }
  expect(cookiesSet()).toHaveProperty('reflow-access-token', 'session-fixture');
});

test.each(['failed response', 'network failure'])('rolls back Auth creation after an app_users %s', async (failure) => {
  answers[adminPath] = () => Response.json({ id: accountId });
  answers[appUserPath] = () => failure === 'failed response' ? new Response(null, { status: 409 }) : Promise.reject(new Error('Fixture network failure'));
  answers[`${adminPath}/${accountId}`] = () => new Response(null, { status: 204 });
  await expect(signUpPatient('en', null, newPatient())).resolves.toEqual({ kind: 'unavailable' });
  expect(requestLog().map(({ path, method }) => [path, method])).toEqual([
    [adminPath, 'POST'], [appUserPath, 'POST'], [`${adminPath}/${accountId}`, 'DELETE'],
  ]);
  expect(new Headers(fetchMock.mock.lastCall?.[1].headers).get('apikey')).toBe(serviceKey);
  expect(setCookie).not.toHaveBeenCalled();
});

test.each([
  { code: 422, error_code: 'email_exists' }, { error_code: 'user_already_exists' },
  { code: 422, msg: 'A user with this email address has already been registered' },
])('maps a duplicate-email response to an email-exists result', async (body) => {
  answers[adminPath] = () => Response.json(body, { status: 422 });
  await expect(signUpPatient('en', null, newPatient())).resolves.toEqual({ kind: 'email-exists' });
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(setCookie).not.toHaveBeenCalled();
});

test('rejects a short password before any network request', async () => {
  await expect(signUpPatient('en', null, newPatient('short'))).resolves.toEqual({ kind: 'invalid', fields: ['password'] });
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
  expect(screen.getByLabelText(copy.password, { selector: 'input' })).toHaveProperty('value', '');
});
