import { caregiverCommandSchema, inviteTokenSchema } from '../../../lib/caregiver/model';
import { z } from 'zod';
import { readSupabaseAccessToken, requestSupabase } from '../../../lib/supabase/session';

const headers = { 'Cache-Control': 'private, no-store' };

export async function POST(request: Request) {
  const origin = request.headers.get('origin');
  const site = request.headers.get('sec-fetch-site');
  if (!origin || (site ? site !== 'same-origin' : origin !== new URL(request.url).origin)) {
    return new Response(null, { status: 403, headers });
  }
  const parsed = caregiverCommandSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return new Response(null, { status: 400, headers });
  const accessToken = await readSupabaseAccessToken();
  if (!accessToken) return new Response(null, { status: 401, headers });
  try {
    const command = parsed.data;
    const rpc = {
      invite: { name: 'create_caregiver_invite', body: {} },
      accept: { name: 'accept_caregiver_invite', body: command.kind === 'accept' ? { invitation: command.token } : {} },
      preview: { name: 'preview_caregiver_invite', body: command.kind === 'preview' ? { invitation: command.token } : {} },
      revoke: { name: 'revoke_caregiver', body: command.kind === 'revoke' ? { target_caregiver: command.id } : {} },
    }[command.kind];
    const response = await requestSupabase('/rest/v1/rpc/' + rpc.name, rpc.body, accessToken);
    if (!response.ok) return new Response(null, { status: response.status === 401 ? 401 : 503, headers });
    const result: unknown = await response.json();
    if (command.kind === 'invite') {
      const token = inviteTokenSchema.safeParse(result);
      return token.success ? Response.json({ token: token.data }, { headers }) : new Response(null, { status: 403, headers });
    }
    if (command.kind === 'preview') {
      const preview = z.object({ patientName: z.string() }).safeParse(result);
      return preview.success ? Response.json(preview.data, { headers }) : new Response(null, { status: 409, headers });
    }
    return new Response(null, { status: result === true ? 204 : 409, headers });
  } catch {
    return new Response(null, { status: 503, headers });
  }
}
