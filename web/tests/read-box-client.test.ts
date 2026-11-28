import { expect, test, vi } from 'vitest';
import { loadBoxReadingConfig, boxReadingConfig } from '../lib/reading/box-reading-config';
import { uploadBoxPhoto } from '../lib/reading/read-box-client';
import { shrunkSize } from '../lib/reading/shrink-photo';
import { renderTemplate } from '../lib/messages';

test('shared/box-reading.json holds D12 and D14 as defaults', () => {
  expect(boxReadingConfig.photo).toEqual({
    status: 'default', id: 'D12', value: { maxWidthPx: 1000, mimeType: 'image/jpeg', jpegQuality: 0.8 },
  });
  expect(boxReadingConfig.model).toEqual({
    status: 'default', id: 'D14', value: { names: ['accounts/fireworks/models/minimax-m3', 'accounts/fireworks/routers/kimi-k3-fast'], output: 'json-schema' },
  });
});

test('a config whose call timeouts do not fit the route duration fails to load', () => {
  const tooSlow = structuredClone(boxReadingConfig);
  tooSlow.call.value.requestTimeoutMs = 40_000;
  expect(loadBoxReadingConfig(tooSlow).success).toBe(false);
  const tooManyModels = structuredClone(boxReadingConfig);
  tooManyModels.model.value.names.push('a-third-model');
  expect(loadBoxReadingConfig(tooManyModels).success).toBe(false);
});

test('a photo is shrunk to 1000 px wide and never enlarged', () => {
  expect(shrunkSize(4000, 3000, 1000)).toEqual({ width: 1000, height: 750 });
  expect(shrunkSize(3000, 4000, 1000)).toEqual({ width: 1000, height: 1333 });
  expect(shrunkSize(800, 600, 1000)).toEqual({ width: 800, height: 600 });
  expect(() => shrunkSize(0, 600, 1000)).toThrow();
});

test('the upload shrinks the photo, posts it, and parses the reply', async () => {
  const shrunk = new Blob(['jpeg'], { type: 'image/jpeg' });
  const shrink = vi.fn(async () => shrunk);
  const send = vi.fn(async (_url: string, init: RequestInit) => {
    expect((init.body as FormData).get('photo')).toBeInstanceOf(Blob);
    return Response.json({ kind: 'unreadable', fake: false, reason: 'truncated' });
  });
  const result = await uploadBoxPhoto(new Blob(['raw']), { send, shrink });
  expect(shrink).toHaveBeenCalledOnce();
  expect(send.mock.calls[0][0]).toBe('/api/read-box');
  expect(result).toEqual({ kind: 'reading', reading: { kind: 'unreadable', fake: false, reason: 'truncated' } });
});

test('the upload turns server errors, bad replies, and network failures into typed errors', async () => {
  const shrink = async () => new Blob(['jpeg']);
  const error = await uploadBoxPhoto(new Blob(), {
    shrink, send: async () => Response.json({ error: 'ai-unavailable' }, { status: 502 }),
  });
  expect(error).toEqual({ kind: 'error', error: 'ai-unavailable' });
  const bad = await uploadBoxPhoto(new Blob(), {
    shrink, send: async () => Response.json({ kind: 'read', fake: false, fields: {}, dose: 2 }),
  });
  expect(bad).toEqual({ kind: 'error', error: 'bad-response' });
  const offline = await uploadBoxPhoto(new Blob(), {
    shrink, send: async () => { throw new TypeError('offline'); },
  });
  expect(offline).toEqual({ kind: 'error', error: 'network' });
});

test('the photo hint comes from a template in both languages', () => {
  expect(renderTemplate('readBox.photoFront', {}, 'en')).toMatch(/front of the medicine box/);
  expect(renderTemplate('readBox.photoFront', {}, 'ar')).toMatch(/ملصق الصيدلية/);
});
