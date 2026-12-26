import { z } from 'zod';
import { readAccount } from '../../../../lib/accounts/server';
import { loadBoxPhoto } from '../../../../lib/console-review/server';

const location = z.object({ caseId: z.uuid(), medicine: z.uuid() });
const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };

export async function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  const target = location.safeParse({ caseId: query.get('case'), medicine: query.get('medicine') });
  if (!target.success) return new Response(null, { status: 404, headers });
  try {
    const photo = await loadBoxPhoto(target.data.caseId, target.data.medicine);
    return photo ? new Response(photo.body, { headers: { ...headers, 'Content-Type': photo.contentType } })
      : new Response(null, { status: await readAccount() ? 404 : 401, headers });
  } catch {
    return new Response(null, { status: 503, headers });
  }
}
