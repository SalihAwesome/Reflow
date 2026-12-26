// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { NotificationOptIn } from '../components/patient-plan/notifications';
import { MonitorOptIn } from '../components/monitoring/actions';

vi.mock('next/navigation', () => ({ usePathname: () => '/', useRouter: () => ({}) }));

const worker = readFileSync('public/sw.js', 'utf8');
const origin = 'https://reflow.test';
const patient = '62000000-0000-4000-8000-000000000001';
const payload = { title: 'Fall detected', body: 'Abu Khalid', tag: 'one', lang: 'ar', patientId: patient, path: '/alerts' };

function phone(endpoint: string) {
  const handlers = new Map<string, (event: object) => void>();
  const stores = new Map<string, Response>();
  const shown: { title: string; body: string; tag: string }[] = [];
  const opened: string[] = [];
  runInNewContext(worker, {
    URL, Response, Object, Boolean,
    self: {
      location: { origin },
      addEventListener: (type: string, handler: (event: object) => void) => handlers.set(type, handler),
      clients: { matchAll: async () => [], openWindow: async (url: string) => { opened.push(url); } },
      registration: {
        pushManager: { getSubscription: async () => ({ endpoint }) },
        getNotifications: async ({ tag }: { tag?: string } = {}) =>
          shown.filter((notice) => notice.tag === tag).map((notice) => ({ ...notice, close: () => {} })),
        showNotification: async (title: string, { body, tag }: { body: string; tag: string }) => { shown.push({ title, body, tag }); },
      },
    },
    caches: { open: async () => ({
      put: async (key: string, value: Response) => stores.set(key, value),
      delete: async (key: string) => stores.delete(key),
      match: async (key: string) => stores.get(key)?.clone(),
    }), delete: async () => true },
  });
  async function dispatch(type: string, event: object) {
    let work: Promise<unknown> | undefined;
    handlers.get(type)!({ ...event, waitUntil: (pending: Promise<unknown>) => { work = pending; } });
    await work;
  }
  return {
    shown, opened,
    signIn: (id: string) => dispatch('message', {
      data: { kind: 'bind-notifications', patientId: id }, source: { url: origin }, ports: [{ postMessage: () => {} }],
    }),
    push: (read: () => unknown) => dispatch('push', { data: { json: read } }),
    tap: (data: object) => dispatch('notificationclick', { notification: { close: () => {}, data } }),
  };
}

const apple = 'https://web.push.apple.com/abc';
const chrome = 'https://fcm.googleapis.com/fcm/send/abc';

test.each([
  ['nobody is signed in', undefined, () => payload],
  ['another account is signed in', '62000000-0000-4000-8000-000000000002', () => payload],
  ['the message is not readable', patient, () => { throw new SyntaxError('bad'); }],
  ['the message lacks a part', patient, () => ({ title: 'Fall detected' })],
])('when %s, an iPhone still shows something that names nothing', async (_name, account, read) => {
  for (const [endpoint, expected] of [[apple, 1], [chrome, 0]] as const) {
    const device = phone(endpoint);
    if (account) await device.signIn(account);
    await device.push(read);
    expect(device.shown).toHaveLength(expected);
    expect(JSON.stringify(device.shown)).not.toMatch(/Fall|Abu/);
  }
});

test('an iPhone shows a repeated push again, and Chrome does not', async () => {
  for (const [endpoint, expected] of [[apple, 2], [chrome, 1]] as const) {
    const device = phone(endpoint);
    await device.signIn(patient);
    await device.push(() => payload);
    await device.push(() => payload);
    expect(device.shown.map((notice) => notice.title)).toEqual(Array(expected).fill('Fall detected'));
  }
});

test('a tap on a chat notification opens the chat', async () => {
  const device = phone(chrome);
  await device.tap({ lang: 'en', path: '/chat' });
  await device.tap({ lang: 'ar', path: '/console/chat' });
  expect(device.opened).toEqual([origin + '/chat', origin + '/ar/console/chat']);
});

const safari = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1';
function browser(userAgent: string, { standalone = false, push = false } = {}) {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(userAgent);
  vi.stubGlobal('navigator', Object.assign(navigator, { standalone }));
  if (push) vi.stubGlobal('PushManager', class {});
}
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

test('Safari on an iPhone shows how to add Reflow to the Home Screen in place of the button', () => {
  browser(safari);
  render(<><NotificationOptIn lang="en" publicKey="key" /><MonitorOptIn lang="ar" /></>);
  expect(screen.queryByRole('button')).toBeNull();
  expect(screen.getByText('Choose “Add to Home Screen”.')).toBeTruthy();
  expect(screen.getByText('افتح Reflow من الشاشة الرئيسية.')).toBeTruthy();
});

test.each([
  ['the installed app', safari, { standalone: true, push: true }],
  ['an old iPhone that opened it from the Home Screen', safari, { standalone: true }],
  ['Chrome on Android', 'Mozilla/5.0 (Linux; Android 14) Chrome/130', { push: true }],
])('%s keeps the button', (_name, userAgent, state) => {
  browser(userAgent, state);
  render(<MonitorOptIn lang="en" />);
  expect(screen.getByRole('button')).toBeTruthy();
  expect(screen.queryByText('Choose “Add to Home Screen”.')).toBeNull();
});
