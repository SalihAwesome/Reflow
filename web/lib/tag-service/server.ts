import 'server-only';

import { z } from 'zod';
import { wallTime } from '../clock';
import { readSupabaseAccessToken, requestSupabase, requestSupabaseAsService } from '../supabase/session';
import { hashSecret, makeTagHandlers } from './handlers';
import { renderTagImage } from './image';
import { snapshotSchema, tagSecret } from './model';

async function serviceCall(path: string, body: object) {
  const response = await requestSupabaseAsService('/rest/v1/rpc/' + path, body);
  if (!response.ok) throw new Error('Tag storage unavailable');
  return response.json() as Promise<unknown>;
}

export const tagHandlers = makeTagHandlers({
  wallTime,
  image: renderTagImage,
  async snapshot(deviceId, tokenHash, version) {
    return snapshotSchema.nullable().parse(await serviceCall('tag_device_snapshot', {
      device_id: deviceId, device_hash: tokenHash, wanted_version: version ?? null,
    }));
  },
  async record(pickup) {
    return z.enum(['stored', 'duplicate', 'stale']).parse(await serviceCall('record_tag_pickup', {
      device_id: pickup.tagId, device_hash: pickup.tokenHash, binding_id: pickup.binding,
      version_id: pickup.version, event_id: pickup.eventId, pickup_time: pickup.occurredAt,
      matched_line: pickup.lineId, occurrence_id: pickup.doseId,
    }));
  },
});

const patientTags = z.object({ boxes: z.array(z.object({
  id: z.uuid(), name: z.string().min(1), linked: z.boolean(), simulated: z.boolean(),
  lastPickup: z.iso.datetime({ offset: true }).nullable(),
})) });
export type TagBoxes = z.infer<typeof patientTags>['boxes'];

export async function loadPatientTags() {
  const token = await readSupabaseAccessToken();
  if (!token) return { kind: 'sign-in' } as const;
  try {
    const response = await requestSupabase('/rest/v1/rpc/patient_tags', {}, token);
    if (response.status === 401 || response.status === 403) return { kind: 'sign-in' } as const;
    if (!response.ok) return { kind: 'unavailable' } as const;
    const data = patientTags.nullable().parse(await response.json());
    return { kind: 'ready', boxes: data?.boxes ?? [] } as const;
  } catch {
    return { kind: 'unavailable' } as const;
  }
}

export async function bindTag(code: unknown, box: unknown) {
  const input = z.object({ code: tagSecret, box: z.uuid() }).safeParse({ code, box });
  const token = await readSupabaseAccessToken();
  if (!token || !input.success) return false;
  const response = await requestSupabase('/rest/v1/rpc/bind_patient_tag', {
    claim_hash: hashSecret(input.data.code), box_id: input.data.box,
  }, token);
  return response.ok && await response.json() === true;
}
