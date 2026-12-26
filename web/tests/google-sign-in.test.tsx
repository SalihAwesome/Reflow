// @vitest-environment jsdom
import { createHash } from 'node:crypto';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import AccountPage from '../app/[lang]/account/page';
import GooglePage from '../app/[lang]/google/page';
import SignInPage from '../app/[lang]/sign-in/page';
import SignUpPage from '../app/[lang]/sign-up/page';
import { GET as callback } from '../app/api/auth/google/callback/route';
import { GET as start } from '../app/api/auth/google/start/route';
import { accountCopy } from '../lib/accounts/copy';
import { confirmGoogleSignIn, finishGoogleSignIn, replaceGoogleSignIn } from '../lib/accounts/google-actions';

const { jar, agent, redirect } = vi.hoisted(() => ({ jar: new Map<string, string>(), agent: { value: 'Chrome' }, redirect: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => jar.has(name) ? { value: jar.get(name) } : undefined,
    set: (name: string, value: string) => jar.set(name, value),
    delete: ({ name }: { name: string }) => jar.delete(name),
  }),
  headers: async () => new Headers({ 'user-agent': agent.value }),
}));
vi.mock('next/navigation', async (importOriginal) => ({
  ...await importOriginal<typeof import('next/navigation')>(), redirect, useRouter: () => ({ refresh: vi.fn() }),
}));

const id = 'd0000000-0000-4000-8000-000000000004';
const email = 'someone@reflow.test';
const session = { access_token: 'google-access', refresh_token: 'google-refresh', expires_in: 3600 };
const renewed = { access_token: 'renewed-access', refresh_token: 'renewed-refresh', expires_in: 3600 };
const tokenGoogle = '/auth/v1/token?grant_type=pkce';
const tokenRefresh = '/auth/v1/token?grant_type=refresh_token';
const state = '/rest/v1/rpc/google_state';
const login = '/rest/v1/rpc/my_login';
const details = '/rest/v1/rpc/my_account';
const role = '/rest/v1/rpc/clock_account';

const sent: { path: string; body: unknown }[] = [];
let answers: Record<string, (token: string | undefined) => Response>;
const ok = (body: unknown = null) => () => Response.json(body);

class Redirected extends Error {
  constructor(readonly href: string) { super('redirect to ' + href); }
}
const sentTo = (work: Promise<unknown>) => work.then(
  () => 'no redirect', (error) => { if (error instanceof Redirected) return error.href; throw error; });

beforeEach(() => {
  vi.stubEnv('SUPABASE_URL', 'https://supabase.invalid');
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'test-service-role-key');
  vi.stubEnv('SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_test');
  vi.stubEnv('REFLOW_GOOGLE_CLIENT_ID', 'client.apps.googleusercontent.com');
  sent.length = 0;
  jar.clear();
  agent.value = 'Chrome';
  redirect.mockReset().mockImplementation((href) => { throw new Redirected(href); });
  answers = {
    [tokenGoogle]: ok({ ...session, user: { email, user_metadata: { name: 'Sam Google' } } }),
    [tokenRefresh]: ok(renewed), [role]: ok({ role: 'patient', demo: null }),
    '/auth/v1/logout?scope=local': () => new Response(null, { status: 204 }),
    '/auth/v1/logout?scope=others': () => new Response(null, { status: 204 }),
  };
  vi.stubGlobal('fetch', vi.fn(async (url: URL, init: RequestInit) => {
    const path = url.pathname + url.search;
    sent.push({ path, body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined });
    if (!answers[path]) throw new Error('Unexpected request ' + path);
    return answers[path](new Headers(init.headers).get('authorization')?.slice(7));
  }));
});

afterEach(() => { cleanup(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

const sessionCookies = () => [jar.get('reflow-access-token'), jar.get('reflow-refresh-token')];
const page = (lang = 'en', step?: string) => GooglePage({ params: Promise.resolve({ lang }), searchParams: Promise.resolve({ step }) });
const begin = (query: string) => start(new Request('https://reflow.test/api/auth/google/start' + query));
const comeBack = (query = '?code=auth-code') => callback(new Request('https://reflow.test/api/auth/google/callback' + query));
const location = async (response: Promise<Response>) => (await response).headers.get('location');
async function signInWithGoogle(known: string, query = '?lang=en') {
  answers[state] = ok(known);
  await begin(query);
  return location(comeBack());
}
function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}

test('the start sends the person to Google with a challenge for a verifier that stays in the browser', async () => {
  const target = new URL((await location(begin('?lang=ar&next=reports')))!);
  const flow = JSON.parse(jar.get('reflow-google-flow')!);
  expect(target.origin + target.pathname).toBe('https://supabase.invalid/auth/v1/authorize');
  expect(Object.fromEntries(target.searchParams)).toMatchObject({
    provider: 'google', redirect_to: 'https://reflow.test/api/auth/google/callback', code_challenge_method: 's256',
    code_challenge: createHash('sha256').update(flow.verifier).digest('base64url'),
  });
  expect(flow).toMatchObject({ lang: 'ar', next: 'reports' });
  vi.stubEnv('REFLOW_GOOGLE_CLIENT_ID', undefined);
  expect(await location(begin('?lang=ar'))).toBe('/ar/sign-in');
});

test('a ready account gets the normal session and lands on a fixed place', async () => {
  expect(await signInWithGoogle('ready', '?lang=ar&next=daily')).toBe('/ar/daily');
  expect(sessionCookies()).toEqual([session.access_token, session.refresh_token]);
  expect(sent.find(({ path }) => path === tokenGoogle)?.body).toEqual({ auth_code: 'auth-code', code_verifier: expect.any(String) });
  expect(await signInWithGoogle('ready', '?lang=en&next=https://example.com')).toBe('/');
});

test.each(['new', 'confirm'])('a %s account gets no session of the website yet', async (known) => {
  expect(await signInWithGoogle(known, '?lang=ar')).toBe('/ar/google');
  expect(sessionCookies()).toEqual([undefined, undefined]);
  expect(jar.has('reflow-google-pending')).toBe(true);
});

test('a waiting request, a missing cookie and a refused code each stop with their own words', async () => {
  expect(await signInWithGoogle('waiting')).toBe('/google?step=waiting');
  expect(await location(comeBack())).toBe('/google?step=failed');
  answers[tokenGoogle] = () => new Response(null, { status: 400 });
  expect(await signInWithGoogle('ready')).toBe('/google?step=failed');
  expect(sessionCookies()).toEqual([undefined, undefined]);
  render(await page('en', 'waiting'));
  expect(screen.getByRole('alert').textContent).toBe(accountCopy.en.waiting);
});

test('signing in again to delete must come back as the same person', async () => {
  jar.set('reflow-access-token', 'old-access');
  answers[details] = (token) => Response.json({ id: token === 'old-access' ? id : 'd0000000-0000-4000-8000-000000000009', role: 'patient', name: 'Sam', email, demo: false });
  expect(await signInWithGoogle('ready', '?lang=en&next=account')).toBe('/google?step=other');
  expect(jar.get('reflow-access-token')).toBe('old-access');
  answers[details] = ok({ id, role: 'patient', name: 'Sam', email, demo: false });
  expect(await signInWithGoogle('ready', '?lang=en&next=account')).toBe('/account');
  expect(jar.get('reflow-access-token')).toBe(session.access_token);
});

test('the page asks a new person for the role and then opens their profile', async () => {
  await signInWithGoogle('new');
  answers[login] = ok({ id, password: false, google: true, googleNow: true });
  answers['/rest/v1/app_users'] = ok();
  answers['/rest/v1/rpc/confirm_google_link'] = ok();
  render(await page());
  expect(screen.getByRole('heading', { name: accountCopy.en.finishTitle })).toBeTruthy();
  expect(screen.getByLabelText(accountCopy.en.name)).toHaveProperty('value', 'Sam Google');
  expect(screen.getByText(accountCopy.en.demoWarning)).toBeTruthy();
  expect(await sentTo(finishGoogleSignIn('en', null, form({ role: 'patient', name: 'Sam' })))).toBe('/profile');
  expect(sessionCookies()).toEqual([renewed.access_token, renewed.refresh_token]);
  expect(jar.has('reflow-google-pending')).toBe(false);
});

test('a new pharmacist sends a request and reads how to sign in later', async () => {
  await signInWithGoogle('new');
  answers[login] = ok({ id, password: false, google: true, googleNow: true });
  answers['/rest/v1/rpc/request_pharmacist_access'] = ok();
  answers['/rest/v1/rpc/confirm_google_link'] = ok();
  const request = { role: 'pharmacist', name: 'Sara', workplace: 'Clinic', licence: 'QA-1' };
  expect(await sentTo(finishGoogleSignIn('ar', null, form(request)))).toBe('/ar/google?step=requested');
  expect(jar.has('reflow-google-pending')).toBe(false);
  expect(sessionCookies()).toEqual([undefined, undefined]);
  render(await page('ar', 'requested'));
  expect(screen.getByRole('heading', { name: accountCopy.ar.requestedTitle })).toBeTruthy();
  expect(screen.getByText(accountCopy.ar.requestedGoogle)).toBeTruthy();
});

test.each(['en', 'ar'] as const)('the page asks for the password once, or for a new one, in %s', async (lang) => {
  const copy = accountCopy[lang];
  await signInWithGoogle('confirm', '?lang=' + lang);
  render(await page(lang));
  expect(screen.getByRole('heading', { name: copy.confirmTitle })).toBeTruthy();
  expect(screen.getByLabelText(copy.password, { selector: 'input' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: copy.unknownPassword }));
  await waitFor(() => expect(screen.getByLabelText(copy.newPassword, { selector: 'input' })).toBeTruthy());
});

test('a wrong password keeps the person outside, the right one lets them in', async () => {
  await signInWithGoogle('confirm');
  Object.assign(answers, {
    [login]: ok({ id, password: true, google: true, googleNow: true }),
    [details]: ok({ id, role: 'patient', name: 'Sam', email, demo: false }),
    '/auth/v1/token?grant_type=password': () => new Response(null, { status: 400 }),
    '/rest/v1/rpc/confirm_google_link': ok(),
  });
  expect(await confirmGoogleSignIn('en', null, form({ password: 'wrong-password' }))).toEqual({ kind: 'wrong-credentials' });
  expect(sessionCookies()).toEqual([undefined, undefined]);
  answers['/auth/v1/token?grant_type=password'] = ok(session);
  expect(await sentTo(confirmGoogleSignIn('en', null, form({ password: 'fixture-password-42' })))).toBe('/');
  expect(sessionCookies()).toEqual([renewed.access_token, renewed.refresh_token]);
});

test('the steps do nothing without a Google sign-in that waits', async () => {
  for (const step of [finishGoogleSignIn, confirmGoogleSignIn, replaceGoogleSignIn]) {
    expect(await step('en', null, form({ password: 'fixture-password-42' }))).toEqual({ kind: 'expired' });
  }
  expect(await sentTo(page())).toBe('/sign-in');
  expect(sent).toEqual([]);
});

test.each(['en', 'ar'] as const)('sign-in and sign-up offer Google only when it is set up, in %s', async (lang) => {
  const name = accountCopy[lang].continueGoogle;
  for (const render_ of [SignInPage, SignUpPage]) {
    render(await render_({ params: Promise.resolve({ lang }) }));
    expect(screen.getByRole('link', { name }).getAttribute('href')).toBe('/api/auth/google/start?lang=' + lang);
    cleanup();
    agent.value = 'Mozilla/5.0 (Linux; Android 14; wv) Chrome/120';
    render(await render_({ params: Promise.resolve({ lang }) }));
    expect(screen.queryByRole('link', { name })).toBeNull();
    cleanup();
    agent.value = 'Chrome';
    vi.stubEnv('REFLOW_GOOGLE_CLIENT_ID', undefined);
    render(await render_({ params: Promise.resolve({ lang }) }));
    expect(screen.queryByRole('link', { name })).toBeNull();
    cleanup();
    vi.stubEnv('REFLOW_GOOGLE_CLIENT_ID', 'client.apps.googleusercontent.com');
  }
});

test.each(['en', 'ar'] as const)('settings work for a person without a password in %s', async (lang) => {
  const copy = accountCopy[lang];
  jar.set('reflow-access-token', session.access_token);
  answers[details] = ok({ id, role: 'patient', name: 'Sam', email, demo: false });
  answers[login] = ok({ id, password: false, google: true, googleNow: false });
  const { container } = render(await AccountPage({ params: Promise.resolve({ lang }) }));
  expect(screen.getByText(copy.googleOnly)).toBeTruthy();
  expect(container.querySelector('input[type="password"]')).toBeNull();
  expect(container.querySelectorAll('main details')).toHaveLength(1);
  fireEvent.click(screen.getByRole('checkbox', { name: copy.deleteUnderstood }));
  fireEvent.submit(screen.getByRole('button', { name: copy.deleteConfirm }).closest('form')!);
  await waitFor(() => expect(screen.getByText(copy.googleAgain)).toBeTruthy());
  expect(screen.getByRole('link', { name: copy.continueGoogle }).getAttribute('href')).toBe(`/api/auth/google/start?lang=${lang}&next=account`);
});
