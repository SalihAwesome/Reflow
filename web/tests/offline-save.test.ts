// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { savePlan } from '../lib/offline/client';

const patientId = '77000000-0000-4000-8000-000000000001';
const plan = { patientId, city: 'Doha', fake: false, active: null };

type Message = { kind: string; plan?: object };
const lastRelease = { postMessage: () => undefined };
const saved: Message[] = [];
const thisRelease = { postMessage: (message: Message, [port]: MessagePort[]) => { saved.push(message); port.postMessage(true); } };
let active: object;
let workers: EventTarget;

beforeEach(() => {
  vi.useFakeTimers();
  saved.length = 0;
  active = lastRelease;
  workers = Object.assign(new EventTarget(), { ready: Promise.resolve(), getRegistration: async () => ({ active }) });
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: workers });
});
afterEach(() => { vi.useRealTimers(); Reflect.deleteProperty(navigator, 'serviceWorker'); });

function update() {
  active = thisRelease;
  workers.dispatchEvent(new Event('controllerchange'));
}

test.each([['while the old worker is asked', 500], ['after the old worker did not answer', 12_000]])(
  'the first page after an update saves the plan when the new worker takes over %s', async (_when, delay) => {
    const work = savePlan(plan, 'en', undefined, new AbortController().signal);
    await vi.advanceTimersByTimeAsync(delay);
    expect(saved).toEqual([]);
    update();
    await vi.advanceTimersByTimeAsync(3_000);
    await work;
    expect(saved).toMatchObject([{ kind: 'save-plan', plan: { patientId } }]);
  });

test('a page that is gone does not save its plan after the update', async () => {
  const page = new AbortController();
  void savePlan(plan, 'en', undefined, page.signal);
  await vi.advanceTimersByTimeAsync(12_000);
  page.abort();
  update();
  await vi.advanceTimersByTimeAsync(3_000);
  expect(saved).toEqual([]);
});
