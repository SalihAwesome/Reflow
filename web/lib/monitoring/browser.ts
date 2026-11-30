import { alertClientSchema } from './model';

export const sessionStartedEvent = 'reflow-session-started';

export async function alertClient(signal?: AbortSignal) {
  const response = await fetch('/api/monitor', { cache: 'no-store', signal });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error('Alerts could not load');
  return alertClientSchema.parse(await response.json());
}

export async function updateMonitor(command: object) {
  const response = await fetch('/api/monitor', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(command),
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) throw new Error('Alert changes could not be saved');
  return response;
}
