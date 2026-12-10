const listeners = new Set<(catchUp: boolean) => void>();
let source: EventSource | undefined;

export function subscribePatientPlanUpdates(listener: (catchUp: boolean) => void) {
  listeners.add(listener);
  if (!source) {
    source = new EventSource('/api/patient-plan/updates');
    const refresh = (event: Event) => {
      const catchUp = event instanceof MessageEvent && event.data === 'ready';
      for (const callback of listeners) callback(catchUp);
    };
    source.addEventListener('message', refresh);
    source.addEventListener('error', refresh);
  }
  return () => {
    listeners.delete(listener);
    if (!listeners.size) {
      source?.close();
      source = undefined;
    }
  };
}
