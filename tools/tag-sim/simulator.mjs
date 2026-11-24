import { randomUUID } from 'node:crypto';
import protocol from '../../shared/tag-protocol.json' with { type: 'json' };

export const pollIntervalMs = protocol.pollSeconds.value * 1000;

/** @param {URL} origin @param {string} tagId @param {string} token @param {(request: Request) => Promise<Response>} fetcher */
export function createTagSimulator(origin, tagId, token, fetcher = fetch) {
  const pollUrl = new URL(protocol.pollPath.replace('<id>', encodeURIComponent(tagId)), origin);
  const eventUrl = new URL(protocol.eventPath.replace('<id>', encodeURIComponent(tagId)), origin);
  const auth = { Authorization: 'Bearer ' + token };
  let etag = null;
  let binding = null;
  let cached = null;
  let anchor = null;

  function sync(serverTime, startedAt, offset) {
    const receivedAt = performance.now();
    anchor = { receivedAt, time: Date.parse(serverTime) + (receivedAt - startedAt) / 2 + offset };
  }

  return {
    state: () => cached,
    async poll() {
      const headers = new Headers(auth);
      if (etag) headers.set('If-None-Match', etag);
      if (cached?.image?.kind === 'packed') headers.set('Reflow-Image-ETag', cached.image.etag);
      const startedAt = performance.now();
      const response = await fetcher(new Request(pollUrl, { headers, redirect: 'error' }));
      if (response.status === 304 && cached) {
        const serverTime = response.headers.get('Reflow-Server-Time') ?? response.headers.get('Date');
        if (serverTime) sync(serverTime, startedAt, cached.demoOffsetMs);
      }
      if (response.ok) {
        const next = await response.json();
        if (next.image.kind === 'cached') {
          if (cached?.image?.kind !== 'packed' || cached.image.etag !== next.image.etag) {
            etag = null;
            cached = null;
            return this.poll();
          }
          next.image = cached.image;
        }
        cached = next;
        etag = response.headers.get('ETag');
        binding = response.headers.get('Reflow-Tag-Binding');
        sync(next.serverTime, startedAt, next.demoOffsetMs);
      }
      return response.status;
    },
    capturePickup() {
      if (!cached || !anchor) throw new Error('Poll the tag before capturing a pickup');
      return {
        binding,
        body: {
          eventId: randomUUID(), planVersion: cached.planVersion,
          occurredAt: new Date(anchor.time + performance.now() - anchor.receivedAt).toISOString(),
        },
      };
    },
    async postPickup(event) {
      const headers = new Headers({ ...auth, 'Content-Type': 'application/json' });
      if (event.binding) headers.set('Reflow-Tag-Binding', event.binding);
      const response = await fetcher(new Request(eventUrl, {
        method: 'POST', headers, body: JSON.stringify(event.body), redirect: 'error',
      }));
      return response.status;
    },
  };
}
