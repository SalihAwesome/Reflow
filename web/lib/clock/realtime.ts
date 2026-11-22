import { z } from 'zod';
import type { RealtimeClock } from './types';

const frameSchema = z.object({
  topic: z.string(),
  event: z.string(),
  ref: z.string().nullish(),
  payload: z.object({ status: z.string().optional() }),
});

export function watchDemoClock(
  config: RealtimeClock,
  refresh: () => void,
  disconnected: () => void,
) {
  const socket = new WebSocket(config.url);
  const topic = 'realtime:reflow-demo-clock';
  const joinRef = '1';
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
    const postgresChanges = ['INSERT', 'UPDATE'].map((event) => ({
      event, schema: 'public', table: 'demo_state', filter: 'pharmacy_id=eq.' + config.pharmacyId,
    }));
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
      refresh();
    }
    if (event === 'postgres_changes' || (event === 'system' && payload.status === 'ok')) refresh();
  });

  function stopTimers() {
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
