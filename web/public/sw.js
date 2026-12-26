// The same files as lib/shell/icons.ts. A new picture has a new name, so the cache changes with this list.
const icons = ['/icon-192.e09099dd.png', '/icon-512.bb8ed6a9.png', '/icon-maskable-512.0693c493.png'];
const iconCache = 'reflow-icons-' + icons.join();

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(iconCache).then((cache) => cache.addAll(icons)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const oldCaches = (await caches.keys()).filter((key) => key.startsWith('reflow-icons-') && key !== iconCache);
    await Promise.all(oldCaches.map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (event.request.mode === 'navigate') event.respondWith(openPage(event, url));
  else if (icons.includes(url.pathname)) event.respondWith(cacheFirst(iconCache, event.request));
  else if (url.pathname.startsWith('/_next/static/')) event.respondWith(cacheFirst(screenCache, event.request));
});

async function cacheFirst(name, request) {
  return (await (await caches.open(name)).match(request, { ignoreVary: true })) ?? fetch(request);
}

// Storage changes run one after another, so a new tap cannot be lost between a read and a write.
let storageWork = Promise.resolve();
function inOrder(change) {
  const work = storageWork.then(change);
  storageWork = work.catch(() => undefined);
  return work;
}

// The patient's plan on this phone, and the screen that shows it without internet.
const planCache = 'reflow-offline-plan';
const planKey = '/offline/plan';
const screenCache = 'reflow-offline-screen';
const screens = ['/en/offline', '/ar/offline'];
const slowPageMs = 8_000;

async function readPlan() {
  return (await (await caches.open(planCache)).match(planKey))?.json();
}

async function writePlan(saved) {
  await (await caches.open(planCache)).put(planKey, Response.json(saved));
}

// Not every page knows today's records. One that does not leaves them out, and the saved ones stay. logsAt says when the
// phone last had them from the server.
function savePlan({ plan, lang, savedAt, logs }) {
  return inOrder(async () => {
    const before = await readPlan();
    const kept = before?.plan.patientId === plan.patientId ? before : { logs: [], logsAt: null };
    await writePlan({ plan, lang, savedAt, ...logs ? { logs, logsAt: savedAt } : { logs: kept.logs, logsAt: kept.logsAt } });
    return true;
  });
}

// The saved screens hold nothing about the patient, so they stay. Fasting help still opens without internet.
const forgetPlan = () => inOrder(() => caches.delete(planCache));

// Next.js puts a hash in the name of each file, so a saved file never goes out of date. The pages are saved after
// their files, and only then do the files of the last release go.
async function saveScreens() {
  const cache = await caches.open(screenCache);
  const wanted = new Set(screens);
  const pages = await Promise.all(screens.map(async (path) => {
    const page = await fetch(path, { cache: 'no-cache', credentials: 'omit' });
    if (!page.ok || page.redirected) throw new Error('The offline screen could not load');
    for (const [file] of (await page.clone().text()).matchAll(/\/_next\/static\/[^"'\\\s<>)]+/g)) wanted.add(file);
    return [path, page];
  }));
  await Promise.all([...wanted].filter((path) => !screens.includes(path)).map(async (file) => {
    if (!await cache.match(file)) await cache.add(file);
  }));
  await Promise.all(pages.map(([path, page]) => cache.put(path, page)));
  for (const request of await cache.keys()) {
    const { pathname, search } = new URL(request.url);
    if (!wanted.has(pathname + search)) await cache.delete(request);
  }
  return true;
}

async function openPage(event, url) {
  // The request continues after the time limit. Its answer can renew the session cookies.
  const page = fetch(event.request);
  event.waitUntil(page.catch(() => undefined));
  const late = new Promise((resolve) => { setTimeout(resolve, slowPageMs); });
  const answer = await Promise.race([page, late]).catch(() => undefined);
  return answer ?? await offlinePage(url).catch(() => undefined) ?? page;
}

async function offlinePage(url) {
  const saved = await readPlan();
  const prefix = /^\/(en|ar)(?=\/|$)/;
  const choice = url.searchParams.get('language');
  const chosen = choice === 'en' || choice === 'ar' ? choice : undefined;
  const lang = chosen ?? prefix.exec(url.pathname)?.[1] ?? saved?.lang ?? 'en';
  const screen = await (await caches.open(screenCache)).match('/' + lang + '/offline', { ignoreVary: true });
  if (!screen) return undefined;
  // The server cannot redirect to the patient's language now, so this does.
  if (chosen && saved && chosen !== saved.lang) await inOrder(async () => writePlan({ ...await readPlan(), lang }));
  // Two slashes at the start would name another site.
  const path = url.pathname.replace(prefix, '').replace(/^\/+/, '/');
  const address = (lang === 'ar' ? '/ar' + path.replace(/^\/$/, '') : path) || '/';
  return address === url.pathname && !chosen ? screen : Response.redirect(new URL(address, self.location.origin).href, 302);
}

// Doses the patient recorded that the server does not have yet, one entry for each dose. An entry holds IDs and times,
// never a medicine name. It stays until the server answers, also through a sign-out.
const doseCache = 'reflow-unsent-doses';
// The page stamps each tap with the phone's own clock, and only the difference is used.
// eslint-disable-next-line no-restricted-properties
const sinceTap = ({ tappedAt }) => Math.max(0, Date.now() - tappedAt);
const doseKey = (id) => '/offline/doses/' + id;
const sendLimitMs = 6_000;
const keepDoseMs = 7 * 24 * 60 * 60 * 1_000;

async function readDoses() {
  const cache = await caches.open(doseCache);
  const doses = await Promise.all((await cache.keys()).map(async (request) => (await cache.match(request))?.json()));
  return doses.filter(Boolean).sort((left, right) => left.tappedAt - right.tappedAt);
}

async function postDose({ patientId, versionId, lineId, scheduledAt }, status, tappedAt) {
  const { status: answer } = await fetch('/api/daily-doses', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(sendLimitMs),
    // The age of the tap stays right when the phone's clock is wrong.
    body: JSON.stringify({ patientId, versionId, lineId, scheduledAt, status, agoMs: sinceTap({ tappedAt }) }),
  });
  return answer;
}

async function sendDose(dose) {
  // The server keeps the old time when the status stays the same, so an undo that still waits goes first.
  if (dose.clearedAt !== undefined) {
    const undone = await postDose(dose, 'cleared', dose.clearedAt);
    if (undone === 401 || undone === 403) return 'signed-out';
    if (![204, 400, 409].includes(undone)) throw new Error('The undo could not be sent');
  }
  const answer = await postDose(dose, dose.status, dose.tappedAt);
  if (answer === 204) return 'saved';
  if (answer === 400 || answer === 409) return 'refused';
  if (answer === 401 || answer === 403) return 'signed-out';
  throw new Error('The dose could not be sent');
}

function settleDose(sent, outcome) {
  return inOrder(async () => {
    const cache = await caches.open(doseCache);
    const latest = await (await cache.match(doseKey(sent.id)))?.json();
    // The patient changed the answer while this one was on its way.
    if (latest?.tappedAt !== sent.tappedAt) return;
    // The patient has to hear about a refused record, but not about a refused undo.
    if (outcome === 'refused' && sent.status !== 'cleared') return cache.put(doseKey(sent.id), Response.json({ ...sent, refused: true }));
    if (outcome === 'signed-out') return sinceTap(sent) > keepDoseMs ? cache.delete(doseKey(sent.id)) : undefined;
    await cache.delete(doseKey(sent.id));
    if (outcome !== 'saved') return;
    const saved = await readPlan();
    if (saved?.plan.patientId !== sent.patientId) return;
    const logs = saved.logs.filter((log) => log.dose_id !== sent.id);
    if (sent.status !== 'cleared') logs.push({
      dose_id: sent.id, status: sent.status, taken_at: sent.status === 'taken' ? sent.recordedAt : null,
    });
    await writePlan({ ...saved, logs });
  });
}

let sending = null;
let sendAgain = false;
// Resolves with the answer for each dose. "complete" is false when the server could not be reached.
function sendDoses() {
  if (sending) {
    sendAgain = true;
    return sending;
  }
  sending = (async () => {
    const outcomes = new Map();
    let complete;
    do {
      sendAgain = false;
      complete = true;
      for (const dose of await readDoses()) {
        if (dose.refused) continue;
        try {
          const outcome = await sendDose(dose);
          await settleDose(dose, outcome);
          outcomes.set(dose.id, outcome);
        } catch {
          complete = false;
          break;
        }
      }
    } while (sendAgain);
    if (!complete) await self.registration.sync?.register('reflow-doses').catch(() => undefined);
    if (outcomes.size) {
      for (const client of await self.clients.matchAll({ type: 'window' })) client.postMessage({ kind: 'doses-sent' });
    }
    return { outcomes, complete };
  })().finally(() => { sending = null; });
  return sending;
}

async function recordDose(dose) {
  await inOrder(async () => {
    const cache = await caches.open(doseCache);
    const waiting = await (await cache.match(doseKey(dose.id)))?.json();
    const clearedAt = waiting?.status === 'cleared' ? waiting.tappedAt : waiting?.clearedAt;
    await cache.put(doseKey(dose.id), Response.json(dose.status === 'cleared' ? dose : { ...dose, clearedAt }));
  });
  const late = new Promise((resolve) => { setTimeout(resolve, sendLimitMs); });
  return (await Promise.race([sendDoses(), late]))?.outcomes.get(dose.id) ?? 'waiting';
}

self.addEventListener('sync', (event) => {
  if (event.tag !== 'reflow-doses') return;
  // A failed sync makes the browser try again later.
  event.waitUntil(sendDoses().then(({ complete }) => { if (!complete) throw new Error('Doses still wait'); }));
});

const offlineRequests = {
  'save-plan': savePlan,
  'save-screens': saveScreens,
  'read-plan': async () => await readPlan() ?? null,
  'forget-plan': forgetPlan,
  'record-dose': ({ dose }) => recordDose(dose),
  'read-doses': readDoses,
  'send-doses': async () => (await sendDoses()).complete,
  'forget-dose': ({ id }) => inOrder(async () => (await caches.open(doseCache)).delete(doseKey(id))),
  'forget-doses': () => inOrder(() => caches.delete(doseCache)),
};

const displaying = new Map();
const bindingCache = 'reflow-notification-binding';
const bindingKey = '/api/notifications/local-binding';
let bindingWrite = Promise.resolve();
let bindingVersion = 0;

function bindNotifications(patientId) {
  bindingVersion += 1;
  const write = bindingWrite.then(async () => {
    const cache = await caches.open(bindingCache);
    if (patientId) await cache.put(bindingKey, new Response(patientId));
    else await cache.delete(bindingKey);
    const previous = await self.registration.getNotifications();
    for (const notice of previous) {
      if (notice.data?.patientId && notice.data.patientId !== patientId) notice.close();
    }
    // Another account uses this phone now. A session that only ended keeps its plan for the same patient.
    if (patientId && ![undefined, patientId].includes((await readPlan())?.plan.patientId)) await forgetPlan();
    return true;
  });
  bindingWrite = write.catch(() => undefined);
  return write;
}

// again shows a notification although the same one is already there.
function presentNotification(payload, timing, again = false) {
  if (!payload || typeof payload.title !== 'string' || typeof payload.body !== 'string'
    || typeof payload.tag !== 'string' || typeof payload.lang !== 'string' || typeof payload.patientId !== 'string') return Promise.resolve({ shown: false });
  const key = JSON.stringify([payload.patientId, payload.tag]);
  const pending = displaying.get(key);
  if (pending && !again) return pending;
  const presentation = (async () => {
    const binding = bindingVersion;
    await bindingWrite;
    const stored = await (await caches.open(bindingCache)).match(bindingKey);
    if (!stored || await stored.text() !== payload.patientId) return { shown: false };
    const existing = await self.registration.getNotifications({ tag: payload.tag });
    if (binding !== bindingVersion) return { shown: false };
    if (existing.length && !again) return { shown: true };

    // Sample at the browser display request and return the sample only after it succeeds.
    const firedAtMs = timing && Math.round(performance.timeOrigin + performance.now() + timing.clockOffsetMs);
    await self.registration.showNotification(payload.title, {
      body: payload.body,
      tag: payload.tag,
      lang: payload.lang,
      dir: payload.lang === 'ar' ? 'rtl' : 'ltr',
      icon: icons[0],
      data: { lang: payload.lang, patientId: payload.patientId, path: payload.path },
    });
    return timing ? { shown: true, timing: { id: timing.id, firedAtMs } } : { shown: true };
  })().finally(() => displaying.delete(key));
  displaying.set(key, presentation);
  return presentation;
}

self.addEventListener('message', (event) => {
  if (!event.source?.url || !event.ports[0]) return;
  if (new URL(event.source.url).origin !== self.location.origin) return;
  const message = event.data;
  const timing = typeof message?.timing?.id === 'string' && Number.isFinite(message.timing.clockOffsetMs)
    ? message.timing : undefined;
  const process = message?.kind === 'show-dose'
    ? presentNotification(message.payload, timing).then((result) => timing ? result : result.shown)
    : message?.kind === 'bind-notifications' && (message.patientId === null || typeof message.patientId === 'string')
      ? bindNotifications(message.patientId)
      : Object.hasOwn(offlineRequests, message?.kind) ? offlineRequests[message.kind](message) : null;
  if (!process) return;
  event.waitUntil(process.then(
    (answer) => event.ports[0].postMessage(answer),
    () => event.ports[0].postMessage(timing ? { shown: false } : false),
  ));
});

// Safari takes the permission away when a push shows nothing. Other browsers keep a push for another account silent.
async function fromApple() {
  const subscription = await self.registration.pushManager?.getSubscription();
  return Boolean(subscription?.endpoint.startsWith('https://web.push.apple.com/'));
}

const somethingNew = { en: 'Open Reflow to see what is new.', ar: 'افتح Reflow لترى الجديد.' };

// It says nothing about any account, so whoever holds the phone may read it.
async function showSomethingNew(lang) {
  const chosen = Object.hasOwn(somethingNew, lang) ? lang : (await readPlan().catch(() => undefined))?.lang === 'ar' ? 'ar' : 'en';
  await self.registration.showNotification('Reflow', {
    body: somethingNew[chosen], tag: 'reflow-new', lang: chosen, dir: chosen === 'ar' ? 'rtl' : 'ltr', icon: icons[0], data: { lang: chosen },
  });
}

async function receivePush(data) {
  let payload;
  try {
    payload = data?.json();
  } catch {
    // Safari still needs a notification for a message that cannot be read.
  }
  const apple = await fromApple().catch(() => false);
  const shown = await presentNotification(payload, undefined, apple).then((result) => result.shown, () => false);
  if (!shown && apple) await showSomethingNew(payload?.lang);
}

self.addEventListener('push', (event) => {
  event.waitUntil(receivePush(event.data).catch(() => undefined));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const { lang, path } = event.notification.data ?? {};
  const destination = ['/alerts', '/console/monitor', '/chat', '/console/chat'].includes(path) ? path : '/';
  const prefix = lang === 'ar' ? '/ar' : '';
  const url = new URL(prefix && destination === '/' ? prefix : prefix + destination, self.location.origin).href;
  event.waitUntil((async () => {
    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const existing = clients.find((client) => client.url === url);
    if (existing) await existing.focus();
    else await self.clients.openWindow(url);
  })());
});
