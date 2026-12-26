import 'server-only';

import { z } from 'zod';
import { readSupabaseAccessToken, requestSupabase, requestSupabaseAsService } from '../supabase/session';

const requestSchema = z.object({
  id: z.uuid(), name: z.string(), email: z.string().nullable(), workplace: z.string(), licence: z.string(), requestedAt: z.iso.datetime({ offset: true }),
});
const pharmacySchema = z.object({ id: z.uuid(), name: z.string(), phone: z.string().nullable() });

export type PharmacistRequest = z.infer<typeof requestSchema>;
export type ManagedPharmacy = z.infer<typeof pharmacySchema>;

// Each function answers null to anyone who is not an admin.
async function readAsAdmin<T>(name: string, schema: z.ZodType<T>) {
  const token = await readSupabaseAccessToken();
  if (!token) return null;
  const response = await requestSupabase('/rest/v1/rpc/' + name, {}, token);
  if (response.status === 401) return null;
  if (!response.ok) throw new Error('Access list failed');
  return z.array(schema).nullable().parse(await response.json());
}

export async function loadAccess() {
  try {
    const [requests, pharmacies] = await Promise.all([
      readAsAdmin('admin_pharmacist_requests', requestSchema), readAsAdmin('admin_pharmacies', pharmacySchema),
    ]);
    return requests && pharmacies ? { kind: 'ready', requests, pharmacies } as const : { kind: 'forbidden' } as const;
  } catch {
    return { kind: 'unavailable' } as const;
  }
}

async function changeAsAdmin(name: 'approve_pharmacist' | 'set_pharmacy_phone', body: object) {
  const token = await readSupabaseAccessToken();
  if (!token) return false;
  const response = await requestSupabase('/rest/v1/rpc/' + name, body, token);
  return response.ok && await response.json() === true;
}

const phoneNumber = z.string().regex(/^\+?[0-9]{6,15}$/);
const latinDigits = (value: string) => value.replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x660)).replace(/[\s().-]/g, '');

// The request goes with its login, and the email can ask again. Only an admin gets a list, so the list is also the permission check.
async function rejectRequest(id: string) {
  const requests = await readAsAdmin('admin_pharmacist_requests', requestSchema);
  if (!requests?.some((request) => request.id === id)) return false;
  return (await requestSupabaseAsService('/auth/v1/admin/users/' + id, null, 'DELETE')).ok;
}

export type AccessResult = { kind: 'saved' | 'invalid' | 'unavailable' };

const accessChange = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('approve'), request: z.uuid(), pharmacy: z.uuid() }),
  z.object({ kind: z.literal('reject'), request: z.uuid() }),
  z.object({ kind: z.literal('phone'), pharmacy: z.uuid(), phone: z.string().transform(latinDigits).pipe(z.union([z.literal(''), phoneNumber])) }),
]);

export async function changeAccess(input: unknown): Promise<AccessResult> {
  const change = accessChange.safeParse(input);
  if (!change.success) return { kind: 'invalid' };
  const { data } = change;
  try {
    const done = data.kind === 'reject' ? await rejectRequest(data.request)
      : data.kind === 'approve' ? await changeAsAdmin('approve_pharmacist', { request: data.request, pharmacy: data.pharmacy })
      : await changeAsAdmin('set_pharmacy_phone', { pharmacy: data.pharmacy, new_phone: data.phone });
    return { kind: done ? 'saved' : 'unavailable' };
  } catch {
    return { kind: 'unavailable' };
  }
}
