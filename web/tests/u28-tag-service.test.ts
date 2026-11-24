import { expect, test, vi } from 'vitest';
import { fastingWindow } from '../lib/engine/fasting-window';
import { makeTagHandlers } from '../lib/tag-service/handlers';
import { createTagSimulator } from '../../tools/tag-sim/simulator.mjs';
import { renderTagImage } from '../lib/tag-service/image';
import type { TagSnapshot } from '../lib/tag-service/model';

vi.mock('server-only', () => ({}));

const id = '28000000-0000-4000-8000-000000000001';
const version = '28000000-0000-4000-8000-000000000002';
const next = '28000000-0000-4000-8000-000000000003';
const binding = '28000000-0000-4000-8000-000000000004';
const line = '28000000-0000-4000-8000-000000000005';
const at = Date.parse(fastingWindow('Doha', '2027-02-10').maghrib);
const snapshot: TagSnapshot = { binding, version, city: 'Doha', language: 'en', offsetMs: 0, lines: [
  { id: line, slot: 'iftar', timing: null, quantity: 1, unit: 'tablet' },
] };

test('the simulator keeps its image on approval and redraws on acceptance within one poll', async () => {
  let active = version;
  let approved: string | null = null;
  const handlers = makeTagHandlers({
    wallTime: () => at,
    snapshot: async () => ({ binding, version: active, city: 'Doha', language: 'en', offsetMs: 0, lines: [
      { id: line, slot: 'iftar', timing: null, quantity: active === version ? 1 : 2, unit: 'tablet' },
    ] }),
    image: ({ lines }) => new Uint8Array(5000).fill(lines[0].quantity),
    record: async () => 'stored',
  });
  const sim = createTagSimulator(new URL('https://tag-test.invalid'), id, 'a'.repeat(43),
    async (request: Request) => handlers.poll(request, id));
  expect(await sim.poll()).toBe(200);
  const first = sim.state()?.image;
  approved = next;
  expect(await sim.poll()).toBe(304);
  expect(sim.state()?.image).toEqual(first);
  active = approved;
  expect(await sim.poll()).toBe(200);
  expect(sim.state()?.planVersion.value).toBe(next);
  expect(sim.state()?.image).not.toEqual(first);
});

test('rejects an unknown tag token before returning data', async () => {
  const handlers = makeTagHandlers({
    wallTime: () => at,
    snapshot: async () => null,
    image: () => { throw new Error('Wrong tokens cannot render an image'); },
    record: async () => { throw new Error('Wrong tokens cannot record a pickup'); },
  });
  const request = new Request('https://tag-test.invalid', { headers: { Authorization: 'Bearer ' + 'a'.repeat(43) } });
  expect((await handlers.poll(request, id)).status).toBe(401);
});

test('classifies a pickup at the start of the window, then a wrong box at the exclusive deadline', async () => {
  const record = vi.fn(async () => 'stored' as const);
  const handlers = makeTagHandlers({ wallTime: () => at, snapshot: async () => snapshot, image: () => new Uint8Array(), record });
  const sim = createTagSimulator(new URL('https://tag-test.invalid'), id, 'a'.repeat(43),
    async (request: Request) => request.method === 'POST' ? handlers.pickup(request, id) : handlers.poll(request, id));
  expect(await sim.poll()).toBe(200);
  const window = sim.state()?.slots.find(({ dueFrom }: { dueFrom: string }) => Date.parse(dueFrom) === at);
  const first = sim.capturePickup();
  first.body.occurredAt = window.dueFrom;
  expect(await sim.postPickup(first)).toBe(204);
  expect(record).toHaveBeenNthCalledWith(1, expect.objectContaining({ lineId: line, doseId: window.doseId }));
  const second = sim.capturePickup();
  second.body.occurredAt = window.dueUntil;
  expect(await sim.postPickup(second)).toBe(204);
  expect(record).toHaveBeenNthCalledWith(2, expect.objectContaining({ lineId: null, doseId: null }));
});

test('the accepted schedule renders real packed images in both languages', () => {
  const english = renderTagImage(snapshot);
  const arabic = renderTagImage({ ...snapshot, language: 'ar' });
  for (const image of [english, arabic]) {
    expect(image).toHaveLength(5000);
    expect(image.some((byte) => byte !== 0xff)).toBe(true);
  }
  expect(english).not.toEqual(arabic);
});
