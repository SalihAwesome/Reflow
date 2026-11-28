import { afterEach, describe, expect, test, vi } from 'vitest';
import fixtures from '../../supabase/seed/fake-read-box-replies.json';
import { AI_BOUNDARY_MARKER, type ExtractionLogEntry } from '../lib/ai/box-reader';
import { createModelClient, ModelCallError, type ChatRequest, type ModelClient } from '../lib/ai/client';
import { createReadBoxHandler } from '../lib/ai/read-box-handler';
import { boxReadingConfig } from '../lib/reading/box-reading-config';
import * as route from '../app/api/read-box/route';

vi.mock('server-only', () => ({}));

const replies = fixtures.replies;
const [primary, fallback] = boxReadingConfig.model.value.names;
const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const now = new Date('2026-11-22T09:00:00.000Z');

function upload(bytes: Uint8Array | null) {
  const body = new FormData();
  if (bytes) body.append('photo', new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'image/jpeg' }), 'box.jpg');
  return new Request('http://localhost/api/read-box', { method: 'POST', body });
}

// Each entry answers one call in order: a reply body, or an error the call throws.
function setup(...answers: (unknown | Error)[]) {
  let calls = 0;
  const complete = vi.fn<ModelClient['complete']>(async () => {
    const answer = answers[calls++];
    if (answer instanceof Error) throw answer;
    return answer;
  });
  const client: ModelClient = { complete };
  const log = vi.fn<(entry: ExtractionLogEntry) => void>();
  const POST = createReadBoxHandler({ getClient: () => (answers.length === 0 ? null : client), now: () => now, log });
  return { POST, complete, log };
}

afterEach(() => vi.restoreAllMocks());

test('D14 names minimax-m3 first and kimi-k3-fast as the fallback', () => {
  expect(boxReadingConfig.model.value.names).toEqual([
    'accounts/fireworks/models/minimax-m3',
    'accounts/fireworks/routers/kimi-k3-fast',
  ]);
});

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

test('a reply body without choices returns "unreadable" and does not call the fallback', async () => {
  const { POST, complete } = setup(replies.noChoices, replies.read);
  const response = await POST(upload(jpeg));
  expect(await response.json()).toEqual({ kind: 'unreadable', fake: false, reason: 'reply-not-parsed' });
  expect(complete).toHaveBeenCalledTimes(1);
});

test('the call uses the D14 model, a JSON schema, and the photo as a JPEG', async () => {
  const { POST, complete } = setup(replies.read);
  await POST(upload(jpeg));
  expect(complete).toHaveBeenCalledTimes(1);
  const [params] = complete.mock.calls[0];
  expect(params.model).toBe('accounts/fireworks/models/minimax-m3');
  expect(params.max_tokens).toBe(boxReadingConfig.call.value.maxTokens);
  expect(params.response_format.type).toBe('json_schema');
  const { schema } = params.response_format.json_schema;
  expect(Object.keys(schema.properties as object).sort())
    .toEqual(['activeIngredient', 'brand', 'form', 'readable', 'strength']);
  expect(schema.additionalProperties).toBe(false);
  const [system, user] = params.messages;
  expect(system).toEqual({ role: 'system', content: expect.stringMatching(/Never state a dose/) });
  if (user.role !== 'user') throw new Error('expected the photo in a user message');
  expect(user.content[0]).toEqual({
    type: 'image_url',
    image_url: { url: 'data:image/jpeg;base64,' + Buffer.from(jpeg).toString('base64') },
  });
  const propertyNames: string[] = [];
  JSON.stringify(schema, (key, value) => {
    if (key === 'properties') propertyNames.push(...Object.keys(value));
    return value;
  });
  expect(propertyNames.length).toBeGreaterThan(0);
  expect(propertyNames.filter((name) => /dose|frequen|instruction/i.test(name))).toEqual([]);
});

test('every extraction is logged with confidence per field, the model, and the time', async () => {
  const { POST, log } = setup(replies.nullStrength);
  await POST(upload(jpeg));
  expect(log).toHaveBeenCalledTimes(1);
  expect(log.mock.calls[0][0]).toEqual({
    event: 'box-extraction',
    source: AI_BOUNDARY_MARKER,
    at: '2026-11-22T09:00:00.000Z',
    model: 'accounts/fireworks/models/minimax-m3',
    finishReason: 'stop',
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

describe('the fallback model', () => {
  test.each([
    ['an HTTP error', new ModelCallError(400)],
    ['a timeout', new DOMException('The operation was aborted due to timeout', 'TimeoutError')],
    ['a network failure', new TypeError('fetch failed')],
  ])('reads the box after %s from the primary model', async (_name, error) => {
    const { POST, complete, log } = setup(error, replies.read);
    const response = await POST(upload(jpeg));
    expect(response.status).toBe(200);
    expect((await response.json()).kind).toBe('read');
    expect(complete.mock.calls.map(([params]) => params.model)).toEqual([primary, fallback]);
    expect(log.mock.calls.map(([entry]) => [entry.event, entry.model])).toEqual([
      ['box-extraction-failed', primary],
      ['box-extraction', fallback],
    ]);
  });

  test.each(['modelSaysUnreadable', 'nullStrength', 'truncated', 'notJson'] as const)(
    'is not asked when the primary model replies %s',
    async (name) => {
      const { POST, complete } = setup(replies[name], replies.read);
      const response = await POST(upload(jpeg));
      expect((await response.json()).kind).toBe('unreadable');
      expect(complete).toHaveBeenCalledTimes(1);
    },
  );
});

describe('the route refuses bad input before it calls the model', () => {
  test.each([
    ['no photo', null, 400, 'no-photo'],
    ['an empty photo', new Uint8Array(), 400, 'no-photo'],
    ['a PNG', png, 415, 'not-jpeg'],
  ] as const)('%s', async (_name, bytes, status, error) => {
    const { POST, complete } = setup(replies.read);
    const response = await POST(upload(bytes));
    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ error });
    expect(complete).not.toHaveBeenCalled();
  });

  test('a body over the upload limit', async () => {
    const { POST, complete } = setup(replies.read);
    const big = new Uint8Array(boxReadingConfig.maxUploadBytes.value + 1);
    big.set(jpeg);
    const response = await POST(upload(big));
    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({ error: 'too-large' });
    expect(complete).not.toHaveBeenCalled();
  });
});

test('a missing API key returns 503 and calls nothing', async () => {
  const { POST } = setup();
  const response = await POST(upload(jpeg));
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({ error: 'ai-not-configured' });
});

test('when every model fails, the route returns 502, logs each failure, and leaks no detail', async () => {
  const { POST, log } = setup(new Error('secret detail from upstream'), new ModelCallError(503));
  const response = await POST(upload(jpeg));
  expect(response.status).toBe(502);
  const text = await response.text();
  expect(JSON.parse(text)).toEqual({ error: 'ai-unavailable' });
  expect(text).not.toMatch(/secret detail/);
  expect(log.mock.calls.map(([entry]) => entry)).toEqual([
    expect.objectContaining({ event: 'box-extraction-failed', outcome: 'error', model: primary, status: null }),
    expect.objectContaining({ event: 'box-extraction-failed', outcome: 'error', model: fallback, status: 503 }),
  ]);
});

test('the API key is read only from the server environment', () => {
  expect(createModelClient({})).toBeNull();
  expect(createModelClient({ FIREWORKS_API_KEY: '  ' })).toBeNull();
  expect(createModelClient({ ANTHROPIC_API_KEY: 'REFLOW_SENTINEL_KEY_0000' })).toBeNull();
  expect(createModelClient({ FIREWORKS_API_KEY: 'REFLOW_SENTINEL_KEY_0000' })).not.toBeNull();
});

describe('the Fireworks client', () => {
  const request: ChatRequest = {
    model: primary,
    max_tokens: 1,
    messages: [{ role: 'system', content: 'x' }],
    response_format: { type: 'json_schema', json_schema: { name: 'box_reading', schema: {} } },
  };

  test('posts the request to chat completions with the key in a header and a timeout', async () => {
    const send = vi.fn<typeof fetch>(async () => Response.json(replies.read));
    const client = createModelClient({ FIREWORKS_API_KEY: 'REFLOW_SENTINEL_KEY_0000' }, send);
    expect(await client?.complete(request)).toEqual(replies.read);
    const [url, init] = send.mock.calls[0];
    expect(url).toBe('https://api.fireworks.ai/inference/v1/chat/completions');
    expect(String(url)).not.toMatch(/REFLOW_SENTINEL/);
    expect(init?.method).toBe('POST');
    expect(init?.headers).toEqual({ authorization: 'Bearer REFLOW_SENTINEL_KEY_0000', 'content-type': 'application/json' });
    expect(JSON.parse(String(init?.body))).toEqual(request);
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  test('throws the HTTP status, and not the upstream body, on an error reply', async () => {
    const send = async () => Response.json({ error: { message: 'secret detail from upstream' } }, { status: 429 });
    const client = createModelClient({ FIREWORKS_API_KEY: 'k' }, send as typeof fetch);
    const error = await client?.complete(request).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ModelCallError);
    expect(error).toMatchObject({ status: 429 });
    expect(String((error as Error).message)).not.toMatch(/secret detail/);
  });
});

test('the route sets maxDuration from shared/box-reading.json', () => {
  expect(route.maxDuration).toBe(boxReadingConfig.call.value.maxDurationSeconds);
  expect(typeof route.POST).toBe('function');
});
