import { now } from '../clock';
import { notificationClientSchema, notificationFiringSchema } from './model';
import type { notificationPayload } from './payload';

const endpoint = '/api/notifications';

export async function notificationClient(signal?: AbortSignal) {
  const response = await fetch(endpoint, { cache: 'no-store', signal });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error('Notification preferences could not load');
  return notificationClientSchema.parse(await response.json());
}

export async function saveNotificationState(body: object) {
  const response = await fetch(endpoint, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    signal: AbortSignal.timeout(5_000),
  });
  if (!response.ok) throw new Error('Notification preferences could not be saved');
}

type WorkerMessage = {
  kind: 'show-dose';
  payload: ReturnType<typeof notificationPayload>;
  timing?: { id: string; clockOffsetMs: number };
} | { kind: 'bind-notifications'; patientId: string | null };

function requestNotificationWorker(worker: ServiceWorker, message: WorkerMessage) {
  return new Promise<unknown>((resolve) => {
    const channel = new MessageChannel();
    const timeout = setTimeout(() => finish(false), 2_000);
    function finish(shown: unknown) {
      clearTimeout(timeout);
      channel.port1.close();
      resolve(shown);
    }
    channel.port1.onmessage = (event) => finish(event.data);
    worker.postMessage(message, [channel.port2]);
  });
}

export async function sendToNotificationWorker(worker: ServiceWorker, message: WorkerMessage) {
  return await requestNotificationWorker(worker, message) === true;
}

export async function showTimedDose(worker: ServiceWorker, payload: ReturnType<typeof notificationPayload>) {
  const timing = {
    id: crypto.randomUUID(),
    clockOffsetMs: now().getTime() - (performance.timeOrigin + performance.now()),
  };
  const reply = await requestNotificationWorker(worker, { kind: 'show-dose', payload, timing });
  if (reply === true) return { shown: true };
  if (!reply || typeof reply !== 'object' || !('shown' in reply) || reply.shown !== true) return { shown: false };
  const firing = notificationFiringSchema.safeParse('timing' in reply ? reply.timing : undefined);
  return { shown: true, timing: firing.success ? firing.data : undefined };
}

export async function workerRegistration() {
  const registration = await navigator.serviceWorker.getRegistration();
  if (!registration?.active) throw new Error('Notification worker is not ready');
  return registration;
}

export function publicKeyBytes(encoded: string) {
  return Uint8Array.from(atob(encoded.replace(/-/g, '+').replace(/_/g, '/')), (char) => char.charCodeAt(0));
}

export function subscriptionMatchesKey(subscription: PushSubscription, publicKey: string) {
  const subscribed = subscription.options.applicationServerKey;
  const desired = publicKeyBytes(publicKey);
  return subscribed?.byteLength === desired.length
    && new Uint8Array(subscribed).every((value, index) => value === desired[index]);
}
