import { watchPatientPlan } from '../../../../lib/clock/realtime';
import { patientPlanRealtime } from '../../../../lib/patient-plan/server';

export async function GET(request: Request) {
  const realtime = await patientPlanRealtime();
  if (!realtime) return new Response(null, { status: 401 });
  const encoder = new TextEncoder();
  let cleanUp: (() => void) | undefined;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const timer = setTimeout(stop, 25_000);
      const close = watchPatientPlan(realtime, (catchUp, table) => {
        const event = catchUp ? 'ready' : table === 'dose_logs' ? 'dose' : 'plan';
        if (cleanUp) controller.enqueue(encoder.encode('data: ' + event + '\n\n'));
      }, stop);
      function stop() {
        if (!cleanUp) return;
        cleanUp?.();
        controller.close();
      }
      cleanUp = () => {
        cleanUp = undefined;
        clearTimeout(timer);
        close();
        request.signal.removeEventListener('abort', stop);
      };
      if (request.signal.aborted) stop();
      else {
        request.signal.addEventListener('abort', stop, { once: true });
        controller.enqueue(encoder.encode('retry: 5000\n\n'));
      }
    },
    cancel() { cleanUp?.(); },
  });
  return new Response(stream, {
    headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'private, no-store, no-transform' },
  });
}
