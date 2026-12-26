import { afterEach, beforeEach, expect, test, vi } from 'vitest';

const jar = vi.hoisted(() => new Map<string, string>());
vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: (name: string) => jar.has(name) ? { value: jar.get(name) } : undefined, set: vi.fn(), delete: vi.fn() }),
}));

import { POST as account } from '../app/api/app/account/route';
import { POST as accounts } from '../app/api/app/accounts/route';
import { GET } from '../app/api/app/route';

const id = 'd0000000-0000-4000-8000-000000000004';
const email = 'Someone@reflow.test';
const password = 'fixture-password-42';
const session = { access_token: 'google-access', refresh_token: 'google-refresh', expires_in: 3600 };
const fresh = { access_token: 'password-access', refresh_token: 'password-refresh', expires_in: 3600 };
const googleUser = { email, user_metadata: { full_name: 'Sam Google' } };

const tokenPassword = '/auth/v1/token?grant_type=password';
const tokenGoogle = '/auth/v1/token?grant_type=id_token';
const attempt = '/rest/v1/rpc/take_attempt';
const state = '/rest/v1/rpc/google_state';
const login = '/rest/v1/rpc/my_login';
const details = '/rest/v1/rpc/my_account';
const role = '/rest/v1/rpc/clock_account';
const link = '/rest/v1/rpc/confirm_google_link';
const claim = '/rest/v1/rpc/claim_google_account';
const request = '/rest/v1/rpc/request_pharmacist_access';
const appUsers = '/rest/v1/app_users';
const admin = '/auth/v1/admin/users';
const user = '/auth/v1/user';
const drop = '/rest/v1/rpc/drop_unproven_password';
const logoutLocal = '/auth/v1/logout?scope=local';
const logoutOthers = '/auth/v1/logout?scope=others';

type Sent = { path: string; method: string; token: string | null; body: unknown };
const sent: Sent[] = [];
let answers: Record<string, (sent: Sent) => Response>;
const ok = (body: unknown = null) => () => Response.json(body);
const paths = () => sent.map(({ path }) => path);

const myLogin = (values: { password?: boolean; google?: boolean; googleNow?: boolean }) =>
  ok({ id, password: false, google: true, googleNow: true, ...values });
const myDetails = (demo = false) => ok({ id, role: 'patient', name: 'Sam', email, demo });

beforeEach(() => {
  vi.stubEnv('SUPABASE_URL', 'https://supabase.invalid');
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'test-service-role-key');
  vi.stubEnv('SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_test');
  vi.stubEnv('REFLOW_GOOGLE_CLIENT_ID', 'client.apps.googleusercontent.com');
  vi.stubEnv('REFLOW_PASSWORD_RESET_ORIGIN', 'https://reflow.test');
  vi.stubEnv('REFLOW_DEMO_PASSWORD', undefined);
  sent.length = 0;
  jar.clear();
  answers = { [logoutLocal]: () => new Response(null, { status: 204 }), [logoutOthers]: () => new Response(null, { status: 204 }) };
  vi.stubGlobal('fetch', vi.fn(async (url: URL, init: RequestInit) => {
    const entry = {
      path: url.pathname + url.search, method: init.method!, token: new Headers(init.headers).get('authorization')?.slice(7) ?? null,
      body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined,
    };
    sent.push(entry);
    const answer = answers[entry.path];
    if (!answer) throw new Error('Unexpected request ' + entry.path);
    return answer(entry);
  }));
});

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

function post(route: typeof accounts, body: object, headers: Record<string, string> = {}) {
  return route(new Request('https://reflow.test/api/app/x', {
    method: 'POST', body: JSON.stringify(body),
    headers: { origin: 'https://reflow.test', 'content-type': 'application/json', ...headers },
  }));
}
const reply = async (response: Promise<Response>) => (await response).json();
const signedIn = () => jar.set('reflow-access-token', session.access_token);
const signUp = { kind: 'sign-up', role: 'patient', name: ' Sam ', email, password };

test('the app learns the newest version and what the server offers', async () => {
  expect(await reply(GET())).toEqual({
    android: { versionCode: 2, versionName: '0.2.0', url: null }, demo: false, passwordReset: true, google: 'client.apps.googleusercontent.com',
  });
  vi.stubEnv('REFLOW_GOOGLE_CLIENT_ID', undefined);
  vi.stubEnv('REFLOW_DEMO_PASSWORD', password);
  expect(await reply(GET())).toMatchObject({ demo: true, google: null });
});

test('a sign-up counts an attempt, makes the account and hands the app its session', async () => {
  Object.assign(answers, {
    [attempt]: ok(true), [admin]: ok({ id }), [appUsers]: ok(), [tokenPassword]: ok(session), [role]: ok({ role: 'patient', demo: null }),
  });
  expect(await reply(post(accounts, signUp, { 'x-vercel-forwarded-for': '10.1.1.1, 10.2.2.2' }))).toEqual({ kind: 'signed-in', role: 'patient', session });
  expect(paths()).toEqual([attempt, admin, appUsers, tokenPassword, role]);
});

test('the counter gets keyed hashes of the lower-case email and of the address, never the values', async () => {
  answers[attempt] = ok(false);
  const keys = async (headers: Record<string, string>, address = email) => {
    sent.length = 0;
    await post(accounts, { ...signUp, email: address }, headers);
    return sent[0].body as { email_key: string; address_key: string };
  };
  const first = await keys({ 'x-real-ip': '10.1.1.1' });
  expect(JSON.stringify(first)).not.toMatch(/someone|10\.1\.1\.1/i);
  expect(first.email_key).toMatch(/^[0-9a-f]{64}$/);
  expect((await keys({ 'x-vercel-forwarded-for': '10.1.1.1' }, email.toLowerCase()))).toEqual(first);
  expect((await keys({})).address_key).not.toBe(first.address_key);
  sent.length = 0;
  await post(accounts, { kind: 'forgot', lang: 'en', email }, { 'x-real-ip': '10.1.1.1' });
  const reset = sent[0].body as typeof first;
  expect(reset.address_key).toBe(first.address_key);
  expect(reset.email_key).not.toBe(first.email_key);
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'another-key');
  expect((await keys({ 'x-real-ip': '10.1.1.1' })).email_key).not.toBe(first.email_key);
});

test.each([
  ['refused', ok(false), 'too-many-attempts'],
  ['that fails', () => new Response(null, { status: 500 }), 'unavailable'],
])('a counter %s stops the sign-up and the reset mail', async (_name, counter, kind) => {
  answers[attempt] = counter;
  expect(await reply(post(accounts, signUp))).toEqual({ kind });
  expect(await reply(post(accounts, { kind: 'forgot', lang: 'ar', email }))).toEqual({ kind });
  expect(paths()).toEqual([attempt, attempt]);
});

test('wrong fields are answered by the rules and count nothing', async () => {
  expect(await reply(post(accounts, { ...signUp, email: 'no', password: 'short' }))).toEqual({ kind: 'invalid', fields: ['email', 'password'] });
  expect(await reply(post(accounts, { kind: 'forgot', lang: 'en', email: 'no' }))).toEqual({ kind: 'invalid' });
  expect(await reply(post(accounts, { kind: 'reset', token: 't', password: 'short' }))).toEqual({ kind: 'short' });
  expect((await post(accounts, { ...signUp, role: 'admin' })).status).toBe(400);
  expect(sent).toEqual([]);
});

test('a pharmacist sends a request, and a reset mail leads back to the site', async () => {
  const recover = '/auth/v1/recover?redirect_to=' + encodeURIComponent('https://reflow.test/ar/reset-password');
  Object.assign(answers, { [attempt]: ok(true), [admin]: ok({ id }), [request]: ok(), [recover]: ok({}) });
  expect(await reply(post(accounts, { ...signUp, role: 'pharmacist', workplace: 'Clinic', licence: 'QA-1' }))).toEqual({ kind: 'requested' });
  expect(await reply(post(accounts, { kind: 'forgot', lang: 'ar', email }))).toEqual({ kind: 'sent' });
});

test('a reset link changes the password once and ends its session', async () => {
  Object.assign(answers, { [details]: myDetails(), [user]: ok({}) });
  expect(await reply(post(accounts, { kind: 'reset', token: 'recovery', password }))).toEqual({ kind: 'changed' });
  expect(paths()).toEqual([details, user, logoutLocal]);
  answers[details] = myDetails(true);
  expect(await reply(post(accounts, { kind: 'reset', token: 'recovery', password }))).toEqual({ kind: 'demo' });
});

test('the demo needs no password from the app', async () => {
  expect(await reply(post(accounts, { kind: 'demo', role: 'patient' }))).toEqual({ kind: 'unavailable' });
  vi.stubEnv('REFLOW_DEMO_PASSWORD', password);
  Object.assign(answers, { [tokenPassword]: ok(session), [role]: ok({ role: 'patient', demo: null }) });
  expect(await reply(post(accounts, { kind: 'demo', role: 'patient' }))).toEqual({ kind: 'signed-in', role: 'patient', session });
});

const google = { kind: 'google', idToken: 'id-token', nonce: 'raw-nonce' };

test.each([
  ['ready', { kind: 'signed-in', role: 'patient', session }],
  ['new', { kind: 'new', session, name: 'Sam Google', email }],
  ['confirm', { kind: 'confirm', session, email }],
  ['waiting', { kind: 'waiting' }],
])('a Google sign-in that is %s', async (known, expected) => {
  Object.assign(answers, { [tokenGoogle]: ok({ ...session, user: googleUser }), [state]: ok(known), [role]: ok({ role: 'patient', demo: null }) });
  expect(await reply(post(accounts, google))).toEqual(expected);
  expect(sent[0].body).toEqual({ provider: 'google', id_token: 'id-token', nonce: 'raw-nonce' });
  expect(paths().includes(logoutLocal)).toBe(known === 'waiting');
});

test('Google sign-in stays off without a client id and after a token that Supabase refuses', async () => {
  answers[tokenGoogle] = () => new Response(null, { status: 400 });
  expect(await reply(post(accounts, google))).toEqual({ kind: 'unavailable' });
  vi.stubEnv('REFLOW_GOOGLE_CLIENT_ID', undefined);
  sent.length = 0;
  expect(await reply(post(accounts, google))).toEqual({ kind: 'unavailable' });
  expect(sent).toEqual([]);
});

const finish = { kind: 'google-finish', role: 'patient', name: ' Sam ' };
const confirm = { kind: 'google-confirm', password };
const replace = { kind: 'google-replace', password };

test.each([finish, confirm, replace])('$kind needs a session', async (body) => {
  expect((await post(account, body)).status).toBe(401);
  expect(sent).toEqual([]);
});

test.each(['google_state', 'my_login'])('a session that ended at %s answers 401', async (step) => {
  signedIn();
  Object.assign(answers, { [state]: ok('confirm'), [login]: myLogin({}) });
  answers['/rest/v1/rpc/' + step] = () => new Response(null, { status: 401 });
  expect((await post(account, confirm)).status).toBe(401);
});

test.each([finish, confirm, replace])('a password session cannot use $kind', async (body) => {
  signedIn();
  Object.assign(answers, { [state]: ok(body === finish ? 'new' : 'confirm'), [login]: myLogin({ google: false, password: true }) });
  expect(await reply(post(account, body))).toEqual({ kind: 'unavailable' });
  expect(paths()).toEqual([state, login]);
});

test('finishing makes the account and notes the link', async () => {
  signedIn();
  Object.assign(answers, { [state]: ok('new'), [login]: myLogin({}), [appUsers]: ok(), [link]: ok(), [request]: ok() });
  expect(await reply(post(account, finish))).toEqual({ kind: 'saved', role: 'patient' });
  expect(sent.find(({ path }) => path === appUsers)?.body).toEqual({ id, role: 'patient', display_name: 'Sam', fake: true });
  expect(sent.at(-1)).toMatchObject({ path: link, body: { account: id } });
  expect(await reply(post(account, { ...finish, role: 'pharmacist' }))).toEqual({ kind: 'invalid', fields: ['workplace', 'licence'] });
  expect(await reply(post(account, { ...finish, role: 'pharmacist', workplace: 'Clinic', licence: 'QA-1' }))).toEqual({ kind: 'requested' });
  expect((await post(account, { ...finish, role: 'admin' })).status).toBe(400);
});

test.each([
  ['ready', { kind: 'saved', role: 'patient' }], ['waiting', { kind: 'requested' }], ['confirm', { kind: 'unavailable' }],
])('finishing again while %s adds nothing', async (known, expected) => {
  signedIn();
  Object.assign(answers, { [state]: ok(known), [login]: myLogin({}), [role]: ok({ role: 'patient', demo: null }) });
  expect(await reply(post(account, finish))).toEqual(expected);
  expect(paths()).not.toContain(appUsers);
});

test('a login that has a password but no account loses that password before it gets one', async () => {
  signedIn();
  Object.assign(answers, { [state]: ok('new'), [login]: myLogin({ password: true }), [drop]: ok(true), [appUsers]: ok(), [link]: ok() });
  expect(await reply(post(account, finish))).toEqual({ kind: 'saved', role: 'patient' });
  expect(paths()).toEqual([state, login, drop, logoutOthers, appUsers, link]);
});

test('a second try to finish still ends the other sessions before it makes the account', async () => {
  signedIn();
  Object.assign(answers, { [state]: ok('new'), [login]: myLogin({ password: false }), [appUsers]: ok(), [link]: ok() });
  answers[logoutOthers] = () => new Response(null, { status: 500 });
  expect(await reply(post(account, finish))).toEqual({ kind: 'unavailable' });
  expect(paths()).toEqual([state, login, logoutOthers]);
});

test('confirming proves the password of the same account and then links', async () => {
  signedIn();
  Object.assign(answers, {
    [state]: ok('confirm'), [login]: myLogin({ password: true }), [details]: myDetails(), [tokenPassword]: ok(fresh), [link]: ok(),
  });
  expect(await reply(post(account, confirm))).toEqual({ kind: 'saved', role: 'patient' });
  expect(sent.find(({ path }) => path === logoutLocal)?.token).toBe(fresh.access_token);
  expect(sent.at(-1)).toMatchObject({ path: link, body: { account: id } });
});

test.each([
  [400, 'wrong-credentials'], [429, 'too-many-attempts'], [500, 'unavailable'],
])('a password check that answers %i links nothing', async (status, kind) => {
  signedIn();
  Object.assign(answers, {
    [state]: ok('confirm'), [login]: myLogin({ password: true }), [details]: myDetails(), [tokenPassword]: () => new Response(null, { status }),
  });
  expect(await reply(post(account, confirm))).toEqual({ kind });
  expect(paths()).not.toContain(link);
});

test('replacing changes the password, ends every other session and only then claims the account', async () => {
  signedIn();
  Object.assign(answers, {
    [state]: ok('confirm'), [login]: myLogin({ password: true }), [details]: myDetails(), [user]: ok({}), [tokenPassword]: ok(fresh), [claim]: ok(),
  });
  expect(await reply(post(account, replace))).toEqual({ kind: 'signed-in', role: 'patient', session: fresh });
  expect(paths()).toEqual([state, login, details, user, tokenPassword, logoutOthers, claim]);
  expect(sent.find(({ path }) => path === logoutOthers)?.token).toBe(fresh.access_token);

  sent.length = 0;
  answers[logoutOthers] = () => new Response(null, { status: 500 });
  expect(await reply(post(account, replace))).toEqual({ kind: 'unavailable' });
  expect(paths()).not.toContain(claim);
});

test.each([
  ['same_password', 'same-password'], ['weak_password', 'weak-password'],
])('a new password that Supabase refuses with %s', async (code, kind) => {
  signedIn();
  Object.assign(answers, {
    [state]: ok('confirm'), [login]: myLogin({ password: true }), [details]: myDetails(),
    [user]: () => Response.json({ error_code: code }, { status: 422 }),
  });
  expect(await reply(post(account, replace))).toEqual({ kind });
  expect(await reply(post(account, { ...replace, password: 'short' }))).toEqual({ kind: 'invalid' });
});

test.each(['ready', 'new', 'waiting'])('nothing replaces a password while the state is %s', async (known) => {
  signedIn();
  Object.assign(answers, { [state]: ok(known), [login]: myLogin({ password: true }) });
  expect(await reply(post(account, replace))).toEqual({ kind: 'unavailable' });
  expect(paths()).not.toContain(user);
});

const remove = (value: string | null) => ({ kind: 'delete', password: value });
const photos = '/rest/v1/rpc/account_photos';
const erase = '/rest/v1/rpc/delete_account';

test('an account without a password is deleted only right after a Google sign-in', async () => {
  signedIn();
  Object.assign(answers, { [details]: myDetails(), [login]: myLogin({ googleNow: false }), [photos]: ok([]), [erase]: ok(true) });
  expect(await reply(post(account, remove(null)))).toEqual({ kind: 'google-again' });
  expect(paths()).not.toContain(erase);
  answers[login] = myLogin({});
  expect(await reply(post(account, remove(null)))).toEqual({ kind: 'deleted' });
  expect(sent.at(-1)).toMatchObject({ path: erase, body: { account: id } });
});

test('a Google sign-in never deletes an account that has a password without it', async () => {
  signedIn();
  Object.assign(answers, { [details]: myDetails(), [login]: myLogin({ password: true }) });
  for (const value of [null, '']) expect(await reply(post(account, remove(value)))).toEqual({ kind: 'wrong-credentials' });
  expect(paths()).not.toContain(photos);
});

test('a password deletes, a demo account and an ended session do not', async () => {
  signedIn();
  Object.assign(answers, { [details]: myDetails(), [tokenPassword]: ok(fresh), [photos]: ok([]), [erase]: ok(true) });
  expect(await reply(post(account, remove(password)))).toEqual({ kind: 'deleted' });
  answers[details] = myDetails(true);
  expect(await reply(post(account, remove(null)))).toEqual({ kind: 'demo' });
  answers[details] = () => new Response(null, { status: 401 });
  expect(await reply(post(account, remove(password)))).toEqual({ kind: 'signed-out' });
});
