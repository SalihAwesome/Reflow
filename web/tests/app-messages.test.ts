import { generateKeyPairSync, verify } from 'node:crypto';
import { sendNotification, WebPushError } from 'web-push';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { dispatchMonitoring } from '../lib/monitoring/server';
import { firebaseAccount, sendAppMessage } from '../lib/notifications/firebase';
import { pushServiceEndpoint } from '../lib/notifications/model';

vi.mock('server-only', () => ({}));
vi.mock('web-push', async (original) => ({ ...await original<typeof import('web-push')>(), sendNotification: vi.fn() }));

const keys = generateKeyPairSync('rsa', {
  modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});
const receiver = '62000000-0000-4000-8000-000000000001';
const push = vi.mocked(sendNotification);
let made = 0;
// Every test has its own account, so none reads the token that another one fetched.
const account = () => ({ project_id: 'reflow-test', client_email: `sender-${made += 1}@reflow.test`, private_key: keys.privateKey });

type Call = { url: string; init: RequestInit };
let calls: Call[] = [];
let fcm: (address: string) => Response = () => Response.json({ name: 'sent' });
let database: Record<string, unknown[]> = {};

beforeEach(() => {
  calls = [];
  fcm = () => Response.json({ name: 'sent' });
  database = {};
  push.mockReset().mockResolvedValue({ statusCode: 201, body: '', headers: {} });
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.stubGlobal('fetch', vi.fn(async (target: string | URL, init: RequestInit) => {
    const url = String(target);
    calls.push({ url, init });
    if (url.startsWith('https://oauth2.')) return Response.json({ access_token: 'access-' + made, expires_in: 3_600 });
    if (url.startsWith('https://fcm.')) return fcm(JSON.parse(String(init.body)).message.fid);
    // Each claim answers with the next batch, then with nothing.
    const name = url.split('/').pop()!;
    return Response.json(name.startsWith('claim') || name === 'monitor_claim' ? database[name]?.splice(0, 1)[0] ?? [] : null);
  }));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const to = (start: string) => calls.filter(({ url }) => url.startsWith(start));
const rpc = (name: string) => calls.filter(({ url }) => url.endsWith('/' + name)).map(({ init }) => JSON.parse(String(init.body)));
const refusal = (status: number, details: object[]) => () => Response.json({ error: { code: status, details } }, { status });
const message = (kind: 'alert' | 'summary' | 'chat' = 'alert') => ({ address: 'phone', kind, receiver });

test('the sign-in is a JWT that the service account signed, and its token is used until it ends', async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-03-02T07:00:00Z') });
  const sender = account();
  await Promise.all([sendAppMessage(sender, message()), sendAppMessage(sender, message())]);
  expect(to('https://oauth2.')).toHaveLength(1);
  const form = to('https://oauth2.')[0].init.body as URLSearchParams;
  expect(to('https://oauth2.')[0].url).toBe('https://oauth2.googleapis.com/token');
  expect(form.get('grant_type')).toBe('urn:ietf:params:oauth:grant-type:jwt-bearer');
  const [header, claims, signature] = form.get('assertion')!.split('.');
  expect(verify('RSA-SHA256', Buffer.from(header + '.' + claims), keys.publicKey, Buffer.from(signature, 'base64url'))).toBe(true);
  expect(JSON.parse(Buffer.from(header, 'base64url').toString())).toEqual({ alg: 'RS256', typ: 'JWT' });
  const issued = Date.parse('2027-03-02T07:00:00Z') / 1_000;
  expect(JSON.parse(Buffer.from(claims, 'base64url').toString())).toEqual({
    iss: sender.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: 'https://oauth2.googleapis.com/token', iat: issued, exp: issued + 3_600,
  });
  vi.advanceTimersByTime(54 * 60_000);
  await sendAppMessage(sender, message());
  expect(to('https://oauth2.')).toHaveLength(1);
  vi.advanceTimersByTime(2 * 60_000);
  await sendAppMessage(sender, message());
  expect(to('https://oauth2.')).toHaveLength(2);
  vi.useRealTimers();
});

test.each([['alert', 'HIGH'], ['chat', 'HIGH'], ['summary', 'NORMAL']] as const)('a %s message holds no health data', async (kind, priority) => {
  expect(await sendAppMessage(account(), message(kind))).toBe('sent');
  const [{ url, init }] = to('https://fcm.');
  expect(url).toBe('https://fcm.googleapis.com/v1/projects/reflow-test/messages:send');
  expect(new Headers(init.headers).get('authorization')).toBe('Bearer access-' + made);
  expect(JSON.parse(String(init.body))).toEqual({ message: {
    fid: 'phone', data: { kind, account: receiver }, android: { priority, ttl: '3600s', collapse_key: kind },
  } });
});

test.each([
  ['an app that is gone', 404, [{ errorCode: 'UNREGISTERED' }], 'gone'],
  ['a wrong project', 404, [], 'retry'],
  ['a broken address', 400, [{ errorCode: 'INVALID_ARGUMENT' }, { fieldViolations: [{ field: 'message.fid' }] }], 'gone'],
  ['a broken message', 400, [{ errorCode: 'INVALID_ARGUMENT' }, { fieldViolations: [{ field: 'message.android.ttl' }] }], 'retry'],
  ['a refused sign-in', 401, [], 'retry'],
  ['another sender', 403, [{ errorCode: 'SENDER_ID_MISMATCH' }], 'retry'],
  ['a quota', 429, [{ errorCode: 'QUOTA_EXCEEDED' }], 'retry'],
  ['a server error', 500, [], 'retry'],
  ['an overload', 503, [], 'retry'],
] as const)('after %s the device is %s', async (_name, status, details, outcome) => {
  fcm = refusal(status, [...details]);
  expect(await sendAppMessage(account(), message())).toBe(outcome);
});

test('a refused token is fetched again, and an unreachable service keeps the notice', async () => {
  const sender = account();
  fcm = refusal(401, []);
  await sendAppMessage(sender, message());
  fcm = () => { throw new TypeError('offline'); };
  expect(await sendAppMessage(sender, message())).toBe('retry');
  expect(to('https://oauth2.')).toHaveLength(2);
});

test('a slow sign-in does not shorten the time of the send', async () => {
  const limits: AbortSignal[] = [];
  const timeout = vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => {
    const limit = new AbortController().signal;
    limits.push(limit);
    return limit;
  });
  const fetched = vi.mocked(fetch).getMockImplementation()!;
  let madeBeforeSignedIn = 0;
  vi.mocked(fetch).mockImplementation(async (target, init) => {
    const response = await fetched(target, init);
    if (String(target).startsWith('https://oauth2.')) madeBeforeSignedIn = limits.length;
    return response;
  });
  await sendAppMessage(account(), message());
  expect(madeBeforeSignedIn).toBe(1);
  expect(to('https://fcm.')[0].init.signal).toBe(limits[1]);
  timeout.mockRestore();
});

test('a variable that is not a service account configures nothing', () => {
  expect(firebaseAccount()).toBeNull();
  for (const value of ['not json', '{"project_id":"reflow-test"}']) {
    vi.stubEnv('REFLOW_FIREBASE_SERVICE_ACCOUNT', value);
    expect(firebaseAccount()).toBeNull();
  }
  vi.stubEnv('REFLOW_FIREBASE_SERVICE_ACCOUNT', JSON.stringify(account()));
  expect(firebaseAccount()).toMatchObject({ project_id: 'reflow-test' });
});

const id = (n: number) => '62000000-0000-4000-8000-00000000010' + n;
const subscription = (host: string) => ({ endpoint: host, keys: { p256dh: 'a'.repeat(87), auth: 'b'.repeat(22) } });
const notice = { account: receiver, language: 'en', role: 'caregiver' };
const appNotice = { ...notice, id: id(1), kind: 'alert', address: 'phone', subscription: null };
const chatPush = {
  ...notice, id: id(2), kind: 'chat', address: null, role: 'pharmacist', language: 'ar',
  subscription: subscription('https://web.push.apple.com/abc'),
};
const alertPush = {
  id: id(3), recipient: receiver, patientId: id(4), patientName: 'Abu Khalid', role: 'caregiver', summaryDay: null,
  eventCount: null, type: 'sos', slot: null, simulated: false,
  subscription: { ...subscription('https://fcm.googleapis.com/fcm/send/abc'), language: 'en' },
};

function configure({ web, app }: { web?: boolean; app?: boolean }) {
  vi.stubEnv('SUPABASE_URL', 'https://database.test');
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'sb_secret_test');
  for (const name of ['SUBJECT', 'PUBLIC_KEY', 'PRIVATE_KEY']) vi.stubEnv('REFLOW_VAPID_' + name, web ? 'vapid' : '');
  vi.stubEnv('REFLOW_FIREBASE_SERVICE_ACCOUNT', app ? JSON.stringify(account()) : '');
  database = { monitor_claim: [[alertPush]], claim_notices: [app && web ? [appNotice, chatPush] : app ? [appNotice] : [chatPush]] };
}
const finished = () => rpc('finish_notice').map(({ notice_id, outcome }) => [notice_id, outcome]);
const pushed = () => push.mock.calls.map(([target, payload]) => [target.endpoint, JSON.parse(String(payload))]);

test('app notices go out without VAPID keys, and no web queue is touched', async () => {
  configure({ app: true });
  expect(await dispatchMonitoring()).toEqual({ sent: 1, failed: 0 });
  expect(rpc('claim_notices')[0].channels).toEqual(['app']);
  expect(finished()).toEqual([[id(1), 'sent']]);
  expect(rpc('monitor_claim')).toEqual([]);
  expect(push).not.toHaveBeenCalled();
});

test('web pushes go out without Firebase, and no phone is claimed', async () => {
  configure({ web: true });
  expect(await dispatchMonitoring()).toEqual({ sent: 2, failed: 0 });
  expect(rpc('claim_notices')[0].channels).toEqual(['browser']);
  expect(finished()).toEqual([[id(2), 'sent']]);
  expect(to('https://fcm.')).toEqual([]);
});

test('without a channel nothing is claimed or marked as sent', async () => {
  configure({});
  expect(await dispatchMonitoring()).toEqual({ sent: 0, failed: 0 });
  expect(calls).toEqual([]);
});

test('a chat push names nobody and opens the chat of its reader', async () => {
  configure({ web: true, app: true });
  expect(await dispatchMonitoring()).toEqual({ sent: 3, failed: 0 });
  expect(pushed()).toContainEqual(['https://web.push.apple.com/abc', {
    title: 'Reflow', body: 'لديك رسالة جديدة في Reflow', tag: id(2), lang: 'ar', patientId: receiver, path: '/console/chat',
  }]);
});

test('one failing channel does not stop the other', async () => {
  configure({ web: true, app: true });
  database.monitor_claim = [[{ not: 'a job' }]];
  expect(await dispatchMonitoring()).toEqual({ sent: 2, failed: 1 });
  configure({ web: true, app: true });
  database.claim_notices = [[{ not: 'a notice' }]];
  expect(await dispatchMonitoring()).toEqual({ sent: 1, failed: 1 });
});

test('a gone app and an expired browser are dropped, and a failed send waits', async () => {
  configure({ web: true, app: true });
  database.monitor_claim = [];
  database.claim_notices = [[appNotice, { ...appNotice, id: id(5), address: 'old' }, chatPush]];
  fcm = (address) => address === 'old' ? refusal(404, [{ errorCode: 'UNREGISTERED' }])() : refusal(503, [])();
  push.mockRejectedValue(new WebPushError('gone', 410, {}, '', chatPush.subscription.endpoint));
  expect(await dispatchMonitoring()).toEqual({ sent: 0, failed: 1 });
  expect(finished().sort()).toEqual([[id(1), 'retry'], [id(2), 'gone'], [id(5), 'gone']]);
});

test.each([
  ['https://fcm.googleapis.com/fcm/send/abc', true],
  ['https://web.push.apple.com/QGx-1', true],
  ['https://fcm.googleapis.com/fcm/send/', false],
  ['https://web.push.apple.com/', false],
  ['https://web.push.apple.com.evil.test/a', false],
  ['https://evil.test/web.push.apple.com/a', false],
  ['https://api.push.apple.com/a', false],
  ['https://web.push.apple.com:444/a', false],
  ['https://user@web.push.apple.com/a', false],
  ['https://web.push.apple.com/a?b=1', false],
  ['https://web.push.apple.com/a#b', false],
  ['http://web.push.apple.com/a', false],
])('the server sends to %s: %s', (endpoint, allowed) => {
  expect(pushServiceEndpoint(endpoint)).toBe(allowed);
});
