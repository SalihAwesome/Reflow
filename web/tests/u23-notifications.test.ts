import { expect, test } from 'vitest';
import { dueNotifications, localDoseNotification, sendDueNotifications } from '../lib/notifications/schedule';
import { fastingWindow } from '../lib/engine/fasting-window';
import { demoDay } from '../lib/clock/handlers';
import { topics } from '../lib/contracts';
import type { PatientPlan } from '../lib/patient-plan/model';

const minute = 60_000;
const window = fastingWindow('Doha', demoDay.date);
const maghrib = Date.parse(window.maghrib);
const id = 'd0000000-0000-4000-8000-000000000001';
const plan: PatientPlan = {
  id, version: 1, pharmacist: 'Demo Pharmacist',
  lines: [{
    id, medicineId: id, name: 'Metformin', photo: false, kind: 'scheduled', slot: 'iftar',
    timing: null, quantity: 1, unit: 'prescribed-dose',
  }],
};

test('the app at countdown zero and the server use the same scheduled dose tag', async () => {
  const [due] = await dueNotifications(plan, 'Doha', maghrib);
  expect(due.kind).toBe('dose');
  expect((await localDoseNotification(plan, 'Doha', maghrib - 1, maghrib))[0]?.tag).toBe(due.tag);
  expect(await localDoseNotification(plan, 'Doha', maghrib - 2, maghrib - 1)).toEqual([]);
});

test('normal-schedule dose expires after its notification lifetime without a fajr warning', async () => {
  const at = Date.parse('2027-03-21T09:15:00Z');
  const normal: PatientPlan = {
    ...plan, scheduleKind: 'normal',
    lines: [{
      ...plan.lines[0], slot: null,
      timing: { kind: 'fixed-clock', localTime: '12:15', timeZone: 'Asia/Qatar' },
    } as PatientPlan['lines'][number]],
  };
  const due = await dueNotifications(normal, 'Doha', at);
  expect(due).toHaveLength(1);
  expect(due[0]).toMatchObject({
    kind: 'dose', slot: null,
    expiresAt: at + topics.notifications.delivery.value.ttlSeconds * 1_000,
  });
  expect((await localDoseNotification(normal, 'Doha', at - 1, at))[0]?.tag).toBe(due[0].tag);
  expect(await dueNotifications(normal, 'Doha', at + topics.notifications.delivery.value.ttlSeconds * 1_000)).toEqual([]);
});

test('the server skips a scheduled occurrence the app has shown', async () => {
  const [due] = await dueNotifications(plan, 'Doha', maghrib);
  const sent: string[] = [];
  const shown = new Set([due.tag]);
  await sendDueNotifications([due], {
    claim: async ({ tag }) => !shown.has(tag),
    send: async ({ tag }) => { sent.push(tag); },
  });
  expect(sent).toEqual([]);
  shown.clear();
  await sendDueNotifications([due], {
    claim: async ({ tag }) => !shown.has(tag),
    send: async ({ tag }) => { sent.push(tag); },
  });
  expect(sent).toEqual([due.tag]);
});

test('never warns for an empty suhoor slot or for suhoor doses already taken', async () => {
  const deadline = Date.parse(window.nextFajr) - topics.slots.suhoorReminderMinutes.value * minute;
  const suhoor: PatientPlan = { ...plan, lines: [{ ...plan.lines[0], slot: 'suhoor' } as PatientPlan['lines'][number]] };
  const atDeadline = async (candidate: PatientPlan, taken = new Set<string>()) =>
    (await dueNotifications(candidate, 'Doha', deadline, taken)).filter(({ kind }) => kind === 'suhoor-deadline');
  expect(await atDeadline(plan)).toEqual([]);
  const [warning] = await atDeadline(suhoor);
  expect(warning).toMatchObject({ kind: 'suhoor-deadline', minutes: topics.slots.suhoorReminderMinutes.value });
  expect(await atDeadline(suhoor, new Set(warning.doseIds))).toEqual([]);
});

test('the worker suppresses old-account pushes and deduplicates foreground and server delivery', async () => {
  const { readFileSync } = await import('node:fs');
  const { runInNewContext } = await import('node:vm');
  type Handler = (event: {
    data: unknown; source?: { url: string }; ports?: { postMessage: (value: boolean) => void }[];
    waitUntil: (work: Promise<unknown>) => void;
  }) => void;
  const handlers = new Map<string, Handler>();
  const bindings = new Map<string, Response>();
  const shown: string[] = [];
  const origin = 'https://reflow.test';
  runInNewContext(readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8'), {
    URL, Response,
    self: {
      location: { origin },
      addEventListener: (type: string, handler: Handler) => handlers.set(type, handler),
      registration: {
        getNotifications: async () => [],
        showNotification: async (_title: string, { tag }: { tag: string }) => { shown.push(tag); },
      },
    },
    caches: { open: async () => ({
      put: async (key: string, value: Response) => bindings.set(key, value),
      delete: async (key: string) => bindings.delete(key),
      match: async (key: string) => bindings.get(key)?.clone(),
    }) },
  });
  function dispatch(type: string, data: unknown) {
    let work: Promise<unknown> | undefined;
    handlers.get(type)?.({
      data, source: { url: origin }, ports: [{ postMessage: () => undefined }],
      waitUntil: (pending) => { work = pending; },
    });
    return work;
  }
  const recipient = 'd0000000-0000-4000-8000-000000000002';
  const payload = { title: 'Reminder', body: 'Reminder', tag: id, lang: 'en', patientId: recipient };
  await dispatch('message', { kind: 'bind-notifications', patientId: recipient });
  await Promise.all([
    dispatch('message', { kind: 'show-dose', payload }),
    dispatch('push', { json: () => payload }),
  ]);
  expect(shown).toEqual([id]);
  await dispatch('message', { kind: 'bind-notifications', patientId: id });
  await dispatch('push', { json: () => payload });
  expect(shown).toEqual([id]);
});
