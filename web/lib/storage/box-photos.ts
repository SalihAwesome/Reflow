import 'server-only';

const storageDeleteLimit = 1000;

export async function deleteUnkeptPhotos(planVersionId: string): Promise<void> {
  const endpoint = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!endpoint || !serviceKey) throw new Error('Box photo cleanup needs server-side Supabase configuration');

  const headers: Record<string, string> = { apikey: serviceKey, 'Content-Type': 'application/json' };
  if (!serviceKey.startsWith('sb_secret_')) headers.Authorization = 'Bearer ' + serviceKey;

  async function request(path: string, method: 'POST' | 'DELETE', body: object, operation: string) {
    const response = await fetch(new URL(path, endpoint), {
      method,
      headers,
      body: JSON.stringify(body),
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error(operation + ' failed (' + response.status + ')');
    return response;
  }

  const response = await request('/rest/v1/rpc/pending_box_photo_deletions', 'POST', {
    version_id: planVersionId,
  }, 'Box photo lookup');
  const paths: unknown = await response.json();
  if (!Array.isArray(paths) || !paths.every((path): path is string => typeof path === 'string' && path.length > 0)) {
    throw new Error('Invalid pending box photo list');
  }

  for (let offset = 0; offset < paths.length; offset += storageDeleteLimit) {
    const batch = paths.slice(offset, offset + storageDeleteLimit);
    await request('/storage/v1/object/box-photos', 'DELETE', { prefixes: batch }, 'Box photo deletion');
    await request('/rest/v1/rpc/complete_box_photo_deletions', 'POST', {
      version_id: planVersionId,
      paths: batch,
    }, 'Box photo acknowledgement');
  }
}
