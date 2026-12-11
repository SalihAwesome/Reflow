import { z } from 'zod';
import type { RealtimeClock } from './types';

const frameSchema = z.object({
  topic: z.string(),
  event: z.string(),
  ref: z.string().nullish(),
  payload: z.object({
    status: z.string().optional(),
    data: z.object({
      table: z.string(), record: z.object({ status: z.string().optional() }).optional().catch(undefined),
    }).optional().catch(undefined),
  }),
});
type ChangedRow = { table: string; record?: { status?: string } };

export function watchDemoClock(
  config: RealtimeClock,
  refresh: () => void,
  disconnected: () => void,
) {
  return watchChanges(config, 'realtime:reflow-demo-clock', [{
    table: 'demo_state', filter: 'pharmacy_id=eq.' + config.pharmacyId,
  }], refresh, disconnected);
}

export function watchPatientPlan(
  config: Pick<RealtimeClock, 'url' | 'accessToken'>,
  refresh: (catchUp: boolean, row?: ChangedRow) => void,
  disconnected: () => void,
) {
  return watchChanges(config, 'realtime:reflow-patient-plan', [
    { table: 'plan_versions' }, { table: 'dose_logs' },
  ], refresh, disconnected);
}

function watchChanges(
  config: Pick<RealtimeClock, 'url' | 'accessToken'>,
  topic: string,
  sources: readonly { table: string; filter?: string }[],
  refresh: (catchUp: boolean, row?: ChangedRow) => void,
  disconnected: () => void,
) {
  const socket = new WebSocket(config.url);
  const joinRef = '1';
  let catchUp: ReturnType<typeof setTimeout>;
  function joined() {
    clearTimeout(catchUp);
    catchUp = setTimeout(() => refresh(true), 500);
  }
  let nextRef = 2;
  let pendingHeartbeat: string | undefined;
  const joinTimeout = setTimeout(() => socket.close(), 10_000);
  const heartbeat = setInterval(() => {
    if (socket.readyState !== WebSocket.OPEN) return;
    if (pendingHeartbeat) return socket.close();
    pendingHeartbeat = String(nextRef++);
    socket.send(JSON.stringify({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: pendingHeartbeat }));
  }, 20_000);

  socket.addEventListener('open', () => {
    const postgresChanges = sources.flatMap((source) => ['INSERT', 'UPDATE'].map((event) => ({
      event, schema: 'public', ...source,
    })));
    socket.send(JSON.stringify({
      topic,
      event: 'phx_join',
      ref: joinRef,
      join_ref: joinRef,
      payload: { config: { postgres_changes: postgresChanges }, access_token: config.accessToken },
    }));
  });

  socket.addEventListener('message', ({ data }) => {
    if (typeof data !== 'string') return;
    let parsed: unknown;
    try { parsed = JSON.parse(data); } catch { return; }
    const frame = frameSchema.safeParse(parsed);
    if (!frame.success) return;
    const { event, topic: source, ref, payload } = frame.data;
    if (source === 'phoenix' && event === 'phx_reply' && ref === pendingHeartbeat) {
      pendingHeartbeat = undefined;
    }
    if (source !== topic) return;
    if (event === 'phx_error' || event === 'phx_close') return socket.close();
    if (event === 'phx_reply' && ref === joinRef) {
      if (payload.status !== 'ok') return socket.close();
      clearTimeout(joinTimeout);
      joined();
    }
    if (event === 'system' && payload.status === 'ok') joined();
    if (event === 'postgres_changes') {
      clearTimeout(catchUp);
      refresh(false, payload.data);
    }
  });

  function stopTimers() {
    clearTimeout(catchUp);
    clearTimeout(joinTimeout);
    clearInterval(heartbeat);
  }
  function closed() {
    stopTimers();
    disconnected();
  }
  socket.addEventListener('close', closed);

  return () => {
    stopTimers();
    socket.removeEventListener('close', closed);
    socket.close();
  };
}
