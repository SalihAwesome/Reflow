import 'server-only';

import { cache } from 'react';
import { z } from 'zod';
import { readSupabaseAccessToken, requestSupabase, supabaseConfiguration } from '../supabase/session';
import { patientPlanStateSchema } from './model';

export const loadPatientPlan = cache(async () => {
  const token = await readSupabaseAccessToken();
  if (!token) return { kind: 'sign-in' } as const;
  try {
    const response = await requestSupabase('/rest/v1/rpc/patient_plan', {}, token);
    if (response.status === 401 || response.status === 403) return { kind: 'sign-in' } as const;
    if (!response.ok) return { kind: 'unavailable' } as const;
    const plan = patientPlanStateSchema.nullable().parse(await response.json());
    if (!plan) return { kind: 'empty' } as const;
    return { kind: 'ready', plan } as const;
  } catch {
    return { kind: 'unavailable' } as const;
  }
});

export async function patientPlanRealtime() {
  const token = await readSupabaseAccessToken();
  if (!token) return null;
  const response = await requestSupabase('/rest/v1/rpc/patient_plan_updates_allowed', {}, token);
  if (response.status === 404 && (await response.json()).code === 'PGRST202') {
    // Older databases authorize the subscription through the full plan projection.
    if ((await loadPatientPlan()).kind !== 'ready') return null;
  } else if (!response.ok || await response.json() !== true) return null;
  const { endpoint, publicKey } = supabaseConfiguration();
  const url = new URL('/realtime/v1/websocket', endpoint);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  url.searchParams.set('apikey', publicKey);
  url.searchParams.set('vsn', '1.0.0');
  return { url: url.href, accessToken: token };
}

export async function loadPatientPlanPhoto(medicineId: string) {
  const token = await readSupabaseAccessToken();
  if (!token) return null;
  const location = await requestSupabase('/rest/v1/rpc/patient_plan_photo', { medicine_id: medicineId }, token);
  if (!location.ok) return null;
  const path = z.string().nullable().parse(await location.json());
  const parts = path?.split('/');
  if (!parts?.length || parts.some((part) => !part || part === '.' || part === '..')) return null;
  const key = parts.map(encodeURIComponent).join('/');
  const { endpoint, publicKey } = supabaseConfiguration();
  const response = await fetch(new URL('/storage/v1/object/authenticated/box-photos/' + key, endpoint), {
    headers: { apikey: publicKey, Authorization: 'Bearer ' + token },
    cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(8_000),
  });
  const contentType = response.headers.get('Content-Type')?.split(';')[0];
  return response.ok && contentType && ['image/jpeg', 'image/png', 'image/webp', 'image/avif'].includes(contentType)
    ? { body: response.body, contentType } : null;
}
