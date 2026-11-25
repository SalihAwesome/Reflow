const listeners = new Set<() => void>();
let source: EventSource | undefined;

export function subscribePatientPlanUpdates(listener: () => void) {
  listeners.add(listener);
  if (!source) {
    source = new EventSource('/api/patient-plan/updates');
    const refresh = () => { for (const callback of listeners) callback(); };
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
