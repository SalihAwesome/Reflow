// 'joined' and 'lost' report the connection, 'dose' a saved dose, and 'approved' a plan that waits for the patient.
// Only 'changed' says that the plan in use can be different.
export type PlanEvent = 'changed' | 'approved' | 'dose' | 'joined' | 'lost';
const listeners = new Set<(event: PlanEvent) => void>();
let source: EventSource | undefined;

export function subscribePatientPlanUpdates(listener: (event: PlanEvent) => void) {
  listeners.add(listener);
  if (!source) {
    source = new EventSource('/api/patient-plan/updates');
    const report = (event: PlanEvent) => { for (const callback of listeners) callback(event); };
    source.addEventListener('message', ({ data }) => report(data === 'ready' ? 'joined' : data === 'dose' || data === 'approved' ? data : 'changed'));
    source.addEventListener('error', () => report('lost'));
  }
  return () => {
    listeners.delete(listener);
    if (!listeners.size) {
      source?.close();
      source = undefined;
    }
  };
}
