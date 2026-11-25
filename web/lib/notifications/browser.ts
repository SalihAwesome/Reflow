import { notificationClientSchema } from './model';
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

export function sendToNotificationWorker(
  worker: ServiceWorker, message: { kind: 'show-dose'; payload: ReturnType<typeof notificationPayload> }
    | { kind: 'bind-notifications'; patientId: string | null },
) {
  return new Promise<boolean>((resolve) => {
    const channel = new MessageChannel();
    const timeout = setTimeout(() => finish(false), 2_000);
    function finish(shown: boolean) {
      clearTimeout(timeout);
      channel.port1.close();
      resolve(shown);
    }
    channel.port1.onmessage = (event) => finish(event.data === true);
    worker.postMessage(message, [channel.port2]);
  });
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