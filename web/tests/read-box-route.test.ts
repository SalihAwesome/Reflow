import { afterEach, describe, expect, test, vi } from 'vitest';
import fixtures from '../../supabase/seed/fake-read-box-replies.json';
import { AI_BOUNDARY_MARKER, type ExtractionLogEntry, type ModelClient, type ModelReply } from '../lib/ai/box-reader';
import { createModelClient } from '../lib/ai/client';
import { createReadBoxHandler } from '../lib/ai/read-box-handler';
import { boxReadingConfig } from '../lib/reading/box-reading-config';
import * as route from '../app/api/read-box/route';

vi.mock('server-only', () => ({}));

const replies = fixtures.replies as unknown as Record<keyof typeof fixtures.replies, ModelReply>;
const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const now = new Date('2026-11-22T09:00:00.000Z');

function upload(bytes: Uint8Array | null) {
  const body = new FormData();
  if (bytes) body.append('photo', new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'image/jpeg' }), 'box.jpg');
  return new Request('http://localhost/api/read-box', { method: 'POST', body });
}

function setup(reply: ModelReply | Error | null) {
  const create = vi.fn(async () => {
    if (reply instanceof Error) throw reply;
    return reply as ModelReply;
  });
  const client: ModelClient = { messages: { create } };
  const log = vi.fn<(entry: ExtractionLogEntry) => void>();
  const POST = createReadBoxHandler({ getClient: () => (reply === null ? null : client), now: () => now, log });
  return { POST, create, log };
}

afterEach(() => vi.restoreAllMocks());

test('a readable box returns the four fields with their confidence', async () => {
  const { POST } = setup(replies.read);
  const response = await POST(upload(jpeg));
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('no-store');
  const body = await response.json();
  expect(body.kind).toBe('read');
  expect(body.fields.strength).toEqual({ value: 'synthetic-strength', confidence: 0.93 });
});

test('a reply with a missing field returns "unreadable" with status 200', async () => {
  const { POST } = setup(replies.missingField);
  const response = await POST(upload(jpeg));
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ kind: 'unreadable', fake: false, reason: 'reply-not-parsed' });
});

test('the call uses the D14 model, a JSON schema, and the photo as a JPEG', async () => {
  const { POST, create } = setup(replies.read);
  await POST(upload(jpeg));
  expect(create).toHaveBeenCalledTimes(1);
  const [params] = create.mock.calls[0] as unknown as [{
    model: string;
    system: string;
    output_config: { format: { type: string; schema: { properties: Record<string, unknown> } } };
    messages: { content: unknown[] }[];
  }];
  expect(params.model).toBe('claude-sonnet-5-5');
  expect(params.model).toBe(boxReadingConfig.model.value.name);
  expect(params.output_config.format.type).toBe('json_schema');
  expect(Object.keys(params.output_config.format.schema.properties).sort())
    .toEqual(['activeIngredient', 'brand', 'form', 'readable', 'strength']);
  expect(params.output_config.format).not.toHaveProperty('parse');
  const image = params.messages[0].content[0];
  expect(image).toEqual({
    type: 'image',
    source: { type: 'base64', media_type: 'image/jpeg', data: Buffer.from(jpeg).toString('base64') },
  });
  const propertyNames: string[] = [];
  JSON.stringify(params.output_config.format.schema, (key, value) => {
    if (key === 'properties') propertyNames.push(...Object.keys(value));
    return value;
  });
  expect(propertyNames.length).toBeGreaterThan(0);
  expect(propertyNames.filter((name) => /dose|frequen|instruction/i.test(name))).toEqual([]);
  expect(params.system).toMatch(/Never state a dose/);
});

test('every extraction is logged with confidence per field, the model, and the time', async () => {
  const { POST, log } = setup(replies.nullStrength);
  await POST(upload(jpeg));
  expect(log).toHaveBeenCalledTimes(1);
  expect(log.mock.calls[0][0]).toEqual({
    event: 'box-extraction',
    source: AI_BOUNDARY_MARKER,
    at: '2026-11-22T09:00:00.000Z',
    model: 'claude-sonnet-5-5',
    stopReason: 'end_turn',
    outcome: 'unreadable',
    reason: 'field-unreadable',
    fields: {
      brand: { value: 'SYNTHETIC-BRAND', confidence: 0.97 },
      activeIngredient: { value: 'synthetic-ingredient', confidence: 0.95 },
      strength: { value: null, confidence: 0 },
      form: { value: 'synthetic-form', confidence: 0.9 },
    },
  });
});

describe('the route refuses bad input before it calls the model', () => {
  test.each([
    ['no photo', null, 400, 'no-photo'],
    ['an empty photo', new Uint8Array(), 400, 'no-photo'],
    ['a PNG', png, 415, 'not-jpeg'],
  ] as const)('%s', async (_name, bytes, status, error) => {
    const { POST, create } = setup(replies.read);
    const response = await POST(upload(bytes));
    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ error });
    expect(create).not.toHaveBeenCalled();
  });

  test('a body over the upload limit', async () => {
    const { POST, create } = setup(replies.read);
    const big = new Uint8Array(boxReadingConfig.maxUploadBytes.value + 1);
    big.set(jpeg);
    const response = await POST(upload(big));
    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({ error: 'too-large' });
    expect(create).not.toHaveBeenCalled();
  });
});

test('a missing API key returns 503 and calls nothing', async () => {
  const { POST } = setup(null);
  const response = await POST(upload(jpeg));
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({ error: 'ai-not-configured' });
});

test('a failed call returns 502, logs the failure, and leaks no detail', async () => {
  const { POST, log } = setup(new Error('secret detail from upstream'));
  const response = await POST(upload(jpeg));
  expect(response.status).toBe(502);
  const text = await response.text();
  expect(JSON.parse(text)).toEqual({ error: 'ai-unavailable' });
  expect(text).not.toMatch(/secret detail/);
  expect(log.mock.calls[0][0]).toMatchObject({ event: 'box-extraction-failed', outcome: 'error' });
});

test('the API key is read only from the server environment', () => {
  expect(createModelClient({})).toBeNull();
  expect(createModelClient({ ANTHROPIC_API_KEY: '  ' })).toBeNull();
  expect(createModelClient({ ANTHROPIC_API_KEY: 'REFLOW_SENTINEL_KEY_0000' })).not.toBeNull();
});

test('the route sets maxDuration from shared/box-reading.json', () => {
  expect(route.maxDuration).toBe(boxReadingConfig.call.value.maxDurationSeconds);
  expect(typeof route.POST).toBe('function');
});
