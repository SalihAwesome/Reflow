import { doseSendLimitMs, doseSendSchema } from '../../../lib/daily-use/occurrence';
import { dailyNow, writeDailyDose } from '../../../lib/daily-use/server';
import { loadPatientPlan } from '../../../lib/patient-plan/server';
import { readSupabaseAccessToken } from '../../../lib/supabase/session';

const answer = (status: number) => new Response(null, { status, headers: { 'Cache-Control': 'private, no-store' } });

// The service worker (public/sw.js) reads these codes. After 400 or 409 it stops sending the dose and tells the patient.
// After 401, 403 or 503 it keeps the dose and sends it again later.
export async function POST(request: Request) {
  if (request.headers.get('origin') !== new URL(request.url).origin) return answer(403);
  const input = doseSendSchema.safeParse(await request.json().catch(() => null));
  if (!input.success) return answer(400);
  const { patientId, agoMs, ...update } = input.data;
  const token = await readSupabaseAccessToken();
  if (!token) return answer(401);
  try {
    const state = await loadPatientPlan();
    if (state.kind === 'sign-in') return answer(401);
    if (state.kind === 'unavailable') return answer(503);
    if (state.kind === 'empty' || state.plan.patientId !== patientId) return answer(403);
    if (!state.plan.active || agoMs > doseSendLimitMs) return answer(409);
    const at = new Date((await dailyNow(token)).getTime() - agoMs);
    return answer(await writeDailyDose(state.plan, state.plan.active, update, at) ? 204 : 409);
  } catch {
    return answer(503);
  }
}
