import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { expect, test, vi } from 'vitest';
import type { PlannedDose } from '../lib/daily-use/history';
import { readUnsentDoses, recordDose, withUnsent, type UnsentDose } from '../lib/offline/client';

const origin = 'https://reflow.test';
const patientId = '75000000-0000-4000-8000-000000000001';
const other = '75000000-0000-4000-8000-000000000002';
const plan = { patientId, city: 'Doha', fake: false, active: null };
const script = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');

type Event = Record<string, unknown>;
type Answer = (request: { url: string; init?: RequestInit }) => Response | Promise<Response>;
const offline: Answer = () => { throw new TypeError('Failed to fetch'); };

function worker() {
  const stores = new Map<string, Map<string, Response>>();
  const address = (request: string | Request) => new URL(typeof request === 'string' ? request : request.url, origin).href;
  const store = (name: string) => {
    const entries = stores.get(name) ?? new Map<string, Response>();
    stores.set(name, entries);
    return {
      put: async (key: string, response: Response) => { entries.set(address(key), response); },
      match: async (key: string | Request) => entries.get(address(key))?.clone(),
      delete: async (key: string | Request) => entries.delete(address(key)),
      keys: async () => [...entries.keys()].map((url) => new Request(url)),
      add: async (key: string) => { entries.set(address(key), await request(key)); },
    };
  };
  const handlers = new Map<string, (event: Event) => void>();
  const timers: { run: () => void; ms: number }[] = [];
  const messages: unknown[] = [];
  const syncs: string[] = [];
  const state = { answer: offline, now: 1_000_000 };
  const request = async (target: string | Request, init?: RequestInit) => state.answer({ url: address(target), init });
  runInNewContext(script, {
    URL, Response, AbortSignal, performance, fetch: request,
    Date: class extends Date { static override now() { return state.now; } },
    setTimeout: (run: () => void, ms: number) => { timers.push({ run, ms }); },
    caches: { open: async (name: string) => store(name), delete: async (name: string) => stores.delete(name), keys: async () => [...stores.keys()] },
    self: {
      location: { origin },
      addEventListener: (type: string, handler: (event: Event) => void) => handlers.set(type, handler),
      clients: { matchAll: async () => [{ postMessage: (message: unknown) => messages.push(message) }] },
      registration: { getNotifications: async () => [], sync: { register: async (tag: string) => { syncs.push(tag); } } },
    },
  });
  return {
    state, timers, messages, syncs,
    files: (name: string) => [...stores.get(name)?.keys() ?? []].map((url) => url.replace(origin, '')).sort(),
    ask: (data: object) => new Promise<unknown>((resolve) => {
      handlers.get('message')!({
        data, source: { url: origin }, ports: [{ postMessage: resolve }], waitUntil: () => undefined,
      });
    }),
    open(path: string) {
      let answer: Promise<Response> | undefined;
      handlers.get('fetch')!({
        request: { url: origin + path, method: 'GET', mode: 'navigate' },
        respondWith: (response: Promise<Response>) => { answer = response; }, waitUntil: () => undefined,
      });
      return answer!;
    },
    sync() {
      let work: Promise<unknown> | undefined;
      handlers.get('sync')!({ tag: 'reflow-doses', waitUntil: (pending: Promise<unknown>) => { work = pending; } });
      return work!;
    },
  };
}

const website: Answer = ({ url }) => {
  const { pathname } = new URL(url);
  if (pathname.startsWith('/_next/')) return new Response('file');
  const lang = pathname.slice(1, 3);
  return new Response(`<html lang="${lang}"><link href="/_next/static/app.css"><script src="/_next/static/${lang}.js?dpl=1"></script><script>["\\"/_next/static/lazy.js\\""]</script>`);
};

async function savedPhone(lang: 'en' | 'ar' = 'en') {
  const phone = worker();
  phone.state.answer = website;
  expect(await phone.ask({ kind: 'save-plan', plan, lang, savedAt: '2027-02-10T10:00:00.000Z' })).toBe(true);
  expect(await phone.ask({ kind: 'save-screens' })).toBe(true);
  phone.state.answer = offline;
  return phone;
}

test('without internet every address opens the saved screen in the right language', async () => {
  const phone = await savedPhone();
  expect(await (await phone.open('/')).text()).toContain('lang="en"');
  expect(await (await phone.open('/daily')).text()).toContain('lang="en"');
  expect(await (await phone.open('/ar/plan')).text()).toContain('lang="ar"');
  const chosen = await phone.open('/plan?language=ar');
  expect([chosen.status, chosen.headers.get('location')]).toEqual([302, origin + '/ar/plan']);
  // The installed app always starts at "/", and the patient now reads Arabic.
  expect((await phone.open('/')).headers.get('location')).toBe(origin + '/ar');
});

test('a phone that never had a plan shows the browser\'s own error', async () => {
  await expect(worker().open('/')).rejects.toThrow('Failed to fetch');
});

test('after sign-out the plan is gone and the screen with fasting help still opens', async () => {
  const phone = await savedPhone();
  expect(await phone.ask({ kind: 'forget-plan' })).toBe(true);
  expect(await phone.ask({ kind: 'read-plan' })).toBeNull();
  expect(await (await phone.open('/daily/break-fast')).text()).toContain('lang="en"');
  expect(await (await phone.open('/ar')).text()).toContain('lang="ar"');
  expect((await phone.open('/?language=ar')).headers.get('location')).toBe(origin + '/ar');
});

test('a connection that never answers opens the saved screen after the time limit', async () => {
  const phone = await savedPhone();
  let finish!: (response: Response) => void;
  phone.state.answer = () => new Promise((resolve) => { finish = resolve; });
  const page = phone.open('/');
  phone.timers.find(({ ms }) => ms === 8_000)!.run();
  expect(await (await page).text()).toContain('lang="en"');
  finish(new Response('late'));

  phone.state.answer = () => new Response('live');
  expect(await (await phone.open('/')).text()).toBe('live');
});

test('a new release replaces the saved files', async () => {
  const phone = await savedPhone();
  expect(phone.files('reflow-offline-screen')).toEqual([
    '/_next/static/app.css', '/_next/static/ar.js?dpl=1', '/_next/static/en.js?dpl=1', '/_next/static/lazy.js', '/ar/offline', '/en/offline',
  ]);
  phone.state.answer = ({ url }) => url.includes('/_next/') ? new Response('new') : new Response('<script src="/_next/static/new.js">');
  await phone.ask({ kind: 'save-screens' });
  expect(phone.files('reflow-offline-screen')).toEqual(['/_next/static/new.js', '/ar/offline', '/en/offline']);
  // A release that cannot be saved completely leaves the last one in place.
  phone.state.answer = ({ url }) => { if (url.includes('/_next/')) throw new TypeError(); return new Response('<script src="/_next/static/broken.js">'); };
  expect(await phone.ask({ kind: 'save-screens' })).toBe(false);
  phone.state.answer = offline;
  expect(await (await phone.open('/')).text()).toContain('new.js');
});

test('the plan stays when a session ends and goes when another account uses the phone', async () => {
  const phone = await savedPhone();
  await phone.ask({ kind: 'bind-notifications', patientId: null });
  await phone.ask({ kind: 'bind-notifications', patientId });
  expect(await phone.ask({ kind: 'read-plan' })).toMatchObject({ plan: { patientId }, logs: [] });
  await phone.ask({ kind: 'bind-notifications', patientId: other });
  expect(await phone.ask({ kind: 'read-plan' })).toBeNull();
});

const dose = (status: string, tappedAt: number) => ({
  id: 'dose', patientId, versionId: 'version', lineId: 'line', scheduledAt: '2027-02-10T14:30:00.000Z', status, tappedAt,
  recordedAt: '2027-02-10T14:35:00.000Z',
});

test('an address with two slashes never leads to another site', async () => {
  const phone = await savedPhone('ar');
  for (const path of ['//evil.test', '/en//evil.test?language=ar', '//evil.test/plan?language=en']) {
    const answer = await phone.open(path);
    expect(new URL(answer.headers.get('location')!).origin).toBe(origin);
  }
});

test('the phone remembers whether it knows the records of the day', async () => {
  const phone = await savedPhone();
  expect(await phone.ask({ kind: 'read-plan' })).toMatchObject({ logs: [], logsAt: null });
  const log = { dose_id: 'dose', status: 'taken', taken_at: '2027-02-10T10:30:00.000Z' };
  await phone.ask({ kind: 'save-plan', plan, lang: 'en', savedAt: '2027-02-10T11:00:00.000Z', logs: [log] });
  await phone.ask({ kind: 'save-plan', plan, lang: 'en', savedAt: '2027-02-10T12:00:00.000Z' });
  expect(await phone.ask({ kind: 'read-plan' })).toMatchObject({
    savedAt: '2027-02-10T12:00:00.000Z', logs: [log], logsAt: '2027-02-10T11:00:00.000Z',
  });
  await phone.ask({ kind: 'save-plan', plan: { ...plan, patientId: other }, lang: 'en', savedAt: '2027-02-10T13:00:00.000Z' });
  expect(await phone.ask({ kind: 'read-plan' })).toMatchObject({ logs: [], logsAt: null });
});

test('a dose recorded without internet is sent later with the age of the tap', async () => {
  const phone = await savedPhone();
  expect(await phone.ask({ kind: 'record-dose', dose: dose('not-taken', 900_000) })).toBe('waiting');
  expect(await phone.ask({ kind: 'record-dose', dose: dose('taken', 1_000_000) })).toBe('waiting');
  expect(phone.syncs).toContain('reflow-doses');
  await expect(phone.sync()).rejects.toThrow();

  const sent: unknown[] = [];
  phone.state.answer = ({ url, init }) => { sent.push([url, JSON.parse(String(init?.body))]); return new Response(null, { status: 204 }); };
  phone.state.now += 3_600_000;
  await phone.sync();
  expect(sent).toEqual([[origin + '/api/daily-doses', {
    patientId, versionId: 'version', lineId: 'line', scheduledAt: '2027-02-10T14:30:00.000Z', status: 'taken', agoMs: 3_600_000,
  }]]);
  expect(await phone.ask({ kind: 'read-doses' })).toEqual([]);
  expect(phone.messages).toEqual([{ kind: 'doses-sent' }]);
  // The next start without internet still shows it as taken.
  expect(await phone.ask({ kind: 'read-plan' })).toMatchObject({
    logs: [{ dose_id: 'dose', status: 'taken', taken_at: '2027-02-10T14:35:00.000Z' }],
  });
});

// The page's own code asks the worker, as in the browser.
function openPageFor(phone: ReturnType<typeof worker>) {
  const active = { postMessage: (message: object, [port]: MessagePort[]) => {
    void phone.ask(message).then((answer) => port.postMessage(answer));
  } };
  vi.stubGlobal('navigator', { serviceWorker: { getRegistration: async () => ({ active }) } });
}

test('a dose that waits is sent later with the time the patient named', async () => {
  const phone = await savedPhone();
  openPageFor(phone);
  const tap = Date.parse('2027-02-10T17:00:00Z');
  const named = Date.parse('2027-02-10T14:30:30Z');
  const clock = vi.spyOn(Date, 'now').mockReturnValue(tap);
  phone.state.now = tap;
  const planned = {
    id: 'dose', versionId: 'version', lineId: 'line', medicineId: 'medicine', name: 'Metformin', slot: 'iftar',
    scheduledAt: '2027-02-10T14:30:00.000Z', closesAt: '2027-02-10T16:30:00.000Z',
  } satisfies PlannedDose;
  expect(await recordDose(patientId, planned, 'taken', named)).toBe('waiting');

  const unsent = await phone.ask({ kind: 'read-doses' }) as UnsentDose[];
  expect(withUnsent([{ ...planned, log: undefined }], unsent)[0].log?.taken_at).toBe('2027-02-10T14:30:30.000Z');

  const sent: { agoMs: number }[] = [];
  phone.state.answer = ({ init }) => { sent.push(JSON.parse(String(init?.body))); return new Response(null, { status: 204 }); };
  phone.state.now = tap + 3_600_000;
  await phone.sync();
  // The server takes this age from its own clock, which gives the named time again.
  expect(phone.state.now - sent[0].agoMs).toBe(named);
  expect(await phone.ask({ kind: 'read-plan' })).toMatchObject({
    logs: [{ dose_id: 'dose', status: 'taken', taken_at: '2027-02-10T14:30:30.000Z' }],
  });
  clock.mockRestore();
  vi.unstubAllGlobals();
});

test('without a service worker the named time still reaches the server', async () => {
  vi.stubGlobal('navigator', {});
  vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2027-02-10T17:00:00Z'));
  const post = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => new Response(null, { status: 204 }));
  vi.stubGlobal('fetch', post);
  const planned = { id: 'dose', versionId: 'version', lineId: 'line', medicineId: 'medicine', name: 'Metformin', slot: 'iftar',
    scheduledAt: '2027-02-10T14:30:00.000Z', closesAt: '2027-02-10T16:30:00.000Z' } satisfies PlannedDose;
  expect(await recordDose(patientId, planned, 'taken', Date.parse('2027-02-10T16:00:00Z'))).toBe('saved');
  expect(JSON.parse(String(post.mock.calls[0][1].body))).toMatchObject({ agoMs: 3_600_000 });
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test.each([204, 409])('an undo that waits goes before the new time, also after an answer of %i', async (undone) => {
  const phone = await savedPhone();
  await phone.ask({ kind: 'record-dose', dose: dose('cleared', 900_000) });
  await phone.ask({ kind: 'record-dose', dose: dose('not-taken', 950_000) });
  await phone.ask({ kind: 'record-dose', dose: dose('taken', 960_000) });
  const sent: unknown[] = [];
  phone.state.answer = ({ init }) => {
    const { status, agoMs } = JSON.parse(String(init?.body));
    sent.push([status, agoMs]);
    return new Response(null, { status: status === 'cleared' ? undone : 204 });
  };
  await phone.sync();
  expect(sent).toEqual([['cleared', 100_000], ['taken', 40_000]]);
  expect(await phone.ask({ kind: 'read-doses' })).toEqual([]);
});

test('an answer given again after an undo keeps every waiting dose on the page', async () => {
  const phone = await savedPhone();
  openPageFor(phone);
  const planned = (lineId: string) => ({
    id: lineId, versionId: '75000000-0000-4000-8000-000000000002', lineId, medicineId: 'medicine', name: 'Metformin', slot: 'iftar',
    scheduledAt: '2027-02-10T14:30:00.000Z', closesAt: '2027-02-10T16:30:00.000Z',
  }) satisfies PlannedDose;
  const [first, second] = ['75000000-0000-4000-8000-000000000003', '75000000-0000-4000-8000-000000000004'].map(planned);
  for (const status of ['taken', 'cleared', 'taken'] as const) await recordDose(patientId, first, status);
  await recordDose(patientId, second, 'taken');
  expect((await readUnsentDoses(patientId)).map(({ id, status }) => [id, status])).toEqual([[first.id, 'taken'], [second.id, 'taken']]);
  vi.unstubAllGlobals();
});

test.each([
  [204, 'saved', 0], [401, 'signed-out', 1], [403, 'signed-out', 1], [409, 'refused', 1], [500, 'waiting', 1],
])('an answer of %i means %s', async (status, outcome, kept) => {
  const phone = await savedPhone();
  phone.state.answer = () => new Response(null, { status });
  expect(await phone.ask({ kind: 'record-dose', dose: dose('taken', 1_000_000) })).toBe(outcome);
  const doses = await phone.ask({ kind: 'read-doses' }) as object[];
  expect(doses).toHaveLength(kept);
  if (outcome === 'refused') {
    expect(doses[0]).toMatchObject({ refused: true });
    phone.state.answer = () => { throw new Error('A refused dose must not be sent again'); };
    expect(await phone.ask({ kind: 'send-doses' })).toBe(true);
  }
});

test('an answer changed while the first one was on its way is sent too', async () => {
  const phone = await savedPhone();
  const sent: string[] = [];
  let finish!: () => void;
  phone.state.answer = ({ init }) => {
    sent.push(JSON.parse(String(init?.body)).status);
    return sent.length > 1 ? new Response(null, { status: 204 })
      : new Promise((resolve) => { finish = () => resolve(new Response(null, { status: 204 })); });
  };
  const first = phone.ask({ kind: 'record-dose', dose: dose('taken', 1_000_000) });
  await expect.poll(() => sent).toEqual(['taken']);
  const second = phone.ask({ kind: 'record-dose', dose: dose('not-taken', 1_000_500) });
  await expect.poll(async () => await phone.ask({ kind: 'read-doses' })).toMatchObject([{ status: 'not-taken' }]);
  finish();
  await Promise.all([first, second]);
  expect(sent).toEqual(['taken', 'not-taken']);
  expect(await phone.ask({ kind: 'read-doses' })).toEqual([]);
});
