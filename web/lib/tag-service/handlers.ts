import { createHash } from 'node:crypto';
import { z } from 'zod';
import { parsePickup, type TagPollResponse } from '../contracts/tag';
import { parseUtcTime } from '../contracts';
import { tagSecret, type TagSnapshot } from './model';
import { tagWindows } from './schedule';

export type RecordedPickup = {
  tagId: string; tokenHash: string; binding: string; version: string;
  eventId: string; occurredAt: string; lineId: string | null; doseId: string | null;
};

type Dependencies = {
  wallTime: () => number;
  snapshot: (tagId: string, tokenHash: string, version?: string) => Promise<TagSnapshot | null>;
  record: (pickup: RecordedPickup) => Promise<'stored' | 'duplicate' | 'stale'>;
  image: (snapshot: TagSnapshot) => Uint8Array;
};

export const hashSecret = (secret: string) => createHash('sha256').update(secret).digest('hex');
const weakTag = (data: Uint8Array | string) => 'W/"' + createHash('sha256').update(data).digest('hex') + '"';
const noCache = { 'Cache-Control': 'private, no-cache', Vary: 'Authorization, Reflow-Image-ETag' };

function ifNoneMatch(headers: Headers, tag: string) {
  return headers.get('If-None-Match')?.split(',').some((value) => value.trim().replace(/^W\//, '') === tag.slice(2));
}

function credentials(request: Request, id: string) {
  const credential = request.headers.get('Authorization')?.match(/^Bearer (\S+)$/i)?.[1];
  return z.uuid().safeParse(id).success && tagSecret.safeParse(credential).success && credential
    ? hashSecret(credential) : null;
}

async function readPickup(request: Request) {
  if (!request.body) return null;
  const stream = request.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let size = 0;
  let json = '';
  try {
    for (;;) {
      const { done, value } = await stream.read();
      if (done) break;
      size += value.byteLength;
      if (size > 2048) {
        await stream.cancel();
        return null;
      }
      json += decoder.decode(value, { stream: true });
    }
    const pickup = parsePickup(JSON.parse(json + decoder.decode()));
    return pickup.success ? pickup.data : null;
  } catch {
    return null;
  } finally {
    stream.releaseLock();
  }
}

function failure(status: number) {
  return new Response(null, { status, headers: { 'Cache-Control': 'no-store' } });
}

export function makeTagHandlers(deps: Dependencies) {
  return {
    async poll(request: Request, id: string) {
      const tokenHash = credentials(request, id);
      if (!tokenHash) return failure(401);
      try {
        const snapshot = await deps.snapshot(id, tokenHash);
        if (!snapshot) return failure(401);
        const at = deps.wallTime();
        const serverTime = parseUtcTime(new Date(at).toISOString());
        const { binding, offsetMs: demoOffsetMs, version } = snapshot;
        const reason = binding ? 'This tag has no accepted plan.' : 'This tag is not linked to a box.';
        const headers = new Headers({ ...noCache, Date: new Date(at).toUTCString(), 'Reflow-Server-Time': serverTime });
        if (binding) headers.set('Reflow-Tag-Binding', binding);
        const clock = { serverTime, demoOffsetMs };
        let body: TagPollResponse;
        let imageTag: string | null = null;
        if (version) {
          const bitmap = deps.image(snapshot);
          imageTag = weakTag(bitmap);
          const slots = tagWindows(snapshot, at + demoOffsetMs).map(({ doseId, slot, scheduledAt, dueFrom, dueUntil }) => ({
            doseId, slot, scheduledAt, dueFrom, dueUntil,
          }));
          const image = request.headers.get('Reflow-Image-ETag') === imageTag
            ? { kind: 'cached' as const, etag: imageTag }
            : { kind: 'packed' as const, etag: imageTag, base64: Buffer.from(bitmap).toString('base64') };
          body = { ...clock, status: 'active', planVersion: { value: version }, slots, image };
        } else {
          const missing = { value: null, reason } as const;
          body = { ...clock, status: 'inactive', planVersion: missing, slots: [], image: missing };
        }
        const etag = weakTag(JSON.stringify([binding, version, body.slots, imageTag, demoOffsetMs]));
        headers.set('ETag', etag);
        if (ifNoneMatch(request.headers, etag)) return new Response(null, { status: 304, headers });
        return Response.json(body, { headers });
      } catch {
        return failure(503);
      }
    },

    async pickup(request: Request, id: string) {
      const tokenHash = credentials(request, id);
      if (!tokenHash) return failure(401);
      const pickup = await readPickup(request);
      try {
        const version = pickup?.planVersion.value;
        const snapshot = await deps.snapshot(id, tokenHash, version ?? undefined);
        if (!snapshot) return failure(401);
        if (!pickup) return failure(400);
        if (!version) return failure(204);
        if (!snapshot.binding || request.headers.get('Reflow-Tag-Binding') !== snapshot.binding || snapshot.version !== version) {
          return failure(409);
        }
        const occurredAt = Date.parse(pickup.occurredAt);
        const window = tagWindows(snapshot, occurredAt).find(({ dueFrom, dueUntil }) =>
          Date.parse(dueFrom) <= occurredAt && occurredAt < Date.parse(dueUntil));
        const result = await deps.record({
          tagId: id, tokenHash, binding: snapshot.binding, version, eventId: pickup.eventId,
          occurredAt: pickup.occurredAt, lineId: window?.lineId ?? null, doseId: window?.doseId ?? null,
        });
        return failure(result === 'stale' ? 409 : 204);
      } catch {
        return failure(503);
      }
    },
  };
}
