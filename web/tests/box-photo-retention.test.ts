import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { deleteUnkeptPhotos } from '../lib/storage/box-photos';

vi.mock('server-only', () => ({}));

const version = '30000000-0000-4000-8000-000000000004';
const unkept = ['patient/medicine-one.jpg', 'patient/medicine-two.jpg'];
const kept = 'patient/keep.jpg';
const requests = vi.fn<typeof fetch>();

beforeEach(() => {
  requests.mockReset();
  vi.stubGlobal('fetch', requests);
  vi.stubEnv('SUPABASE_URL', 'http://127.0.0.1:54321');
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'u04-test-key');
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

test('deletes exactly the queued photos and only then acknowledges the deletion', async () => {
  const storage = new Set([...unkept, kept]);
  requests.mockResolvedValueOnce(Response.json(unkept));
  requests.mockImplementationOnce(async (_, request) => {
    expect(request?.method).toBe('DELETE');
    const { prefixes } = JSON.parse(String(request?.body));
    for (const path of prefixes) storage.delete(path);
    return Response.json([]);
  });
  requests.mockResolvedValueOnce(new Response(null, { status: 204 }));

  await deleteUnkeptPhotos(version);

  expect([...storage]).toEqual([kept]);
  expect(requests.mock.calls.map(([url, init]) => [
    new URL(String(url)).pathname, init?.method, JSON.parse(String(init?.body)),
  ])).toEqual([
    ['/rest/v1/rpc/pending_box_photo_deletions', 'POST', { version_id: version }],
    ['/storage/v1/object/box-photos', 'DELETE', { prefixes: unkept }],
    ['/rest/v1/rpc/complete_box_photo_deletions', 'POST', { version_id: version, paths: unkept }],
  ]);
});

test('leaves the deletion pending if Storage reports an error', async () => {
  requests
    .mockResolvedValueOnce(Response.json(unkept))
    .mockResolvedValueOnce(new Response(null, { status: 503 }));

  await expect(deleteUnkeptPhotos(version)).rejects.toThrow('Box photo deletion failed (503)');
  expect(requests).toHaveBeenCalledTimes(2);
});

test('makes no Storage call when there are no photos to delete', async () => {
  requests.mockResolvedValueOnce(Response.json([]));
  await deleteUnkeptPhotos(version);
  expect(requests).toHaveBeenCalledTimes(1);
});
