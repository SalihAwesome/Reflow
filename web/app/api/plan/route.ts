import { loadWaitingCase } from '../../../lib/intake/server';

export async function GET() {
  const state = await loadWaitingCase();
  const headers = { 'Cache-Control': 'private, no-store' };
  if (state.kind === 'ready') return Response.json(state.data, { headers });
  const status = { 'sign-in': 401, empty: 404, unavailable: 503 }[state.kind];
  return Response.json({ status: state.kind }, { status, headers });
}
