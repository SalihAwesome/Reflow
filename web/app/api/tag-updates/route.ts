import { watchTagEvents } from '../../../lib/clock/realtime';
import { readSupabaseAccessToken, requestSupabase, supabaseConfiguration } from '../../../lib/supabase/session';

export async function GET(request: Request) {
  const accessToken = await readSupabaseAccessToken();
  if (!accessToken) return new Response(null, { status: 401 });
  try {
    const identity = await requestSupabase('/rest/v1/rpc/clock_account', {}, accessToken);
    if (!identity.ok || !await identity.json()) return new Response(null, { status: 401 });
    const { endpoint, publicKey } = supabaseConfiguration();
    const url = new URL('/realtime/v1/websocket', endpoint);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    url.searchParams.set('apikey', publicKey);
    url.searchParams.set('vsn', '1.0.0');

    let cancel: (() => void) | undefined;
    const signal = new TextEncoder().encode('data: pickup\n\n');
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        function close() {
          if (!cancel) return;
          cancel();
          controller.close();
        }
        const stop = watchTagEvents({ url: url.href, accessToken }, () => {
          if (cancel) controller.enqueue(signal);
        }, close);
        const timer = setTimeout(close, 25_000);
        cancel = () => {
          cancel = undefined;
          clearTimeout(timer);
          stop();
          request.signal.removeEventListener('abort', close);
        };
        if (request.signal.aborted) close();
        else {
          request.signal.addEventListener('abort', close, { once: true });
          controller.enqueue(new TextEncoder().encode('retry: 5000\n\n'));
        }
      },
      cancel() { cancel?.(); },
    });
    return new Response(stream, { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'private, no-store, no-transform' } });
  } catch {
    return new Response(null, { status: 503 });
  }
}
