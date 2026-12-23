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
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || !icons.includes(url.pathname)) {
    return;
  }
  event.respondWith((async () => {
    const cache = await caches.open(iconCache);
    return (await cache.match(event.request)) ?? fetch(event.request);
  })());
});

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
    return true;
  });
  bindingWrite = write.catch(() => undefined);
  return write;
}

function presentNotification(payload, timing) {
  if (!payload || typeof payload.title !== 'string' || typeof payload.body !== 'string'
    || typeof payload.tag !== 'string' || typeof payload.lang !== 'string' || typeof payload.patientId !== 'string') return Promise.resolve({ shown: false });
  const key = JSON.stringify([payload.patientId, payload.tag]);
  const pending = displaying.get(key);
  if (pending) return pending;
  const presentation = (async () => {
    const binding = bindingVersion;
    await bindingWrite;
    const stored = await (await caches.open(bindingCache)).match(bindingKey);
    if (!stored || await stored.text() !== payload.patientId) return { shown: false };
    const existing = await self.registration.getNotifications({ tag: payload.tag });
    if (binding !== bindingVersion) return { shown: false };
    if (existing.length) return { shown: true };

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
      ? bindNotifications(message.patientId) : null;
  if (!process) return;
  event.waitUntil(process.then(
    (shown) => event.ports[0].postMessage(shown),
    () => event.ports[0].postMessage(timing ? { shown: false } : false),
  ));
});

self.addEventListener('push', (event) => {
  event.waitUntil(Promise.resolve().then(() =>
    presentNotification(event.data?.json())).catch(() => undefined));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const { lang, path } = event.notification.data ?? {};
  const destination = path === '/alerts' || path === '/console/monitor' ? path : '/';
  const prefix = lang === 'ar' ? '/ar' : '';
  const url = new URL(prefix && destination === '/' ? prefix : prefix + destination, self.location.origin).href;
  event.waitUntil((async () => {
    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const existing = clients.find((client) => client.url === url);
    if (existing) await existing.focus();
    else await self.clients.openWindow(url);
  })());
});
