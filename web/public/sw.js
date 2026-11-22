const iconCache = 'reflow-icons-v1';
const icons = ['/icon-192.png', '/icon-512.png', '/icon-maskable-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(iconCache).then((cache) => cache.addAll(icons)));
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
