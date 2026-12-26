import { afterEach, expect, it, vi } from 'vitest';
import { z } from 'zod';

vi.mock('server-only', () => ({}));
let token: string | undefined = 'token';
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => token && { value: token } }) }));

import { answerGet, answerPost } from '../lib/app-api/route';

afterEach(() => { token = 'token'; });

const schema = z.object({ name: z.string() });
const reply = async ({ name }: { name: string }) => ({ kind: 'ready', name });
const post = (body: string, headers: Record<string, string> = {}) => new Request('https://reflow.test/api/app/x', {
  method: 'POST', body, headers: { origin: 'https://reflow.test', 'sec-fetch-site': 'same-origin', 'content-type': 'application/json', ...headers },
});

it('answers a good request and keeps it out of every cache', async () => {
  const response = await answerPost(post('{"name":"a"}'), schema, reply);
  expect(await response.json()).toEqual({ kind: 'ready', name: 'a' });
  expect(response.headers.get('cache-control')).toBe('private, no-store');
});

it.each([
  ['another site', post('{"name":"a"}', { 'sec-fetch-site': 'cross-site' }), 403],
  ['a form', post('{"name":"a"}', { 'content-type': 'text/plain' }), 403],
  ['broken JSON', post('{'), 400],
  ['a missing field', post('{}'), 400],
  ['a body that is too large', post(JSON.stringify({ name: 'a'.repeat(70_000) })), 400],
])('refuses %s', async (_name, request, status) => {
  expect((await answerPost(request, schema, reply)).status).toBe(status);
});

it('says when the session is missing or ended, and when the server fails', async () => {
  expect((await answerGet(async () => null)).status).toBe(401);
  expect((await answerGet(async () => { throw new Error('down'); })).status).toBe(503);
  token = undefined;
  expect((await answerPost(post('{"name":"a"}'), schema, reply)).status).toBe(401);
  expect((await answerPost(post('{"name":"a"}'), schema, reply, 'no-session')).status).toBe(200);
});
