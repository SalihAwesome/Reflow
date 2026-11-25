import { z } from 'zod';
import { loadPatientPlanPhoto } from '../../../../lib/patient-plan/server';

const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };

export async function GET(request: Request) {
  const target = z.uuid().safeParse(new URL(request.url).searchParams.get('medicine'));
  if (!target.success) return new Response(null, { status: 404, headers });
  try {
    const photo = await loadPatientPlanPhoto(target.data);
    return photo ? new Response(photo.body, { headers: { ...headers, 'Content-Type': photo.contentType } })
      : new Response(null, { status: 404, headers });
  } catch {
    return new Response(null, { status: 503, headers });
  }
}
