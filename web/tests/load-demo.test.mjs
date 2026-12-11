import { afterEach, expect, test, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { loadDemo } from '../../tools/load-demo.mjs';

const seed = JSON.parse(readFileSync(new URL('../../supabase/seed/demo-accounts.json', import.meta.url), 'utf8'));
const pharmacist = seed.find(({ email }) => email === 'pharmacist@reflow.test');
const demo = { fake: true, savedAt: '2026-12-12T00:00:00Z', rules: [], tables: { 'public.patients': [{ id: 'one' }, { id: 'two' }] } };
const env = {
  SUPABASE_URL: 'https://supabase.invalid', SUPABASE_SERVICE_ROLE_KEY: 'service-key-fixture', REFLOW_DEMO_PASSWORD: 'password-fixture',
};

function stubSupabase() {
  const auth = new Map([[pharmacist.id, {
    id: pharmacist.id, email: pharmacist.email, app_metadata: { fake: true, provider: 'email' }, user_metadata: { fake: true },
    email_confirmed_at: '2026-11-21T00:00:00Z',
  }]]);
  const writes = [];

  vi.stubGlobal('fetch', vi.fn(async (url, { method, headers, body }) => {
    expect(url.origin).toBe(env.SUPABASE_URL);
    expect(headers.get('apikey')).toBe(env.SUPABASE_SERVICE_ROLE_KEY);
    const { pathname } = url;
    const id = pathname.split('/').at(-1);
    const data = body && JSON.parse(body);
    if (method !== 'GET') writes.push({ method, pathname, data });
    if (pathname.startsWith('/auth/v1/admin/users/')) {
      if (method === 'GET') return auth.has(id) ? Response.json(auth.get(id)) : new Response(null, { status: 404 });
      expect(method).toBe('PUT');
      expect(auth.has(id)).toBe(true);
      const user = { ...auth.get(id), ...data };
      auth.set(id, user);
      return Response.json(user);
    }
    if (pathname === '/auth/v1/admin/users' && method === 'POST') {
      expect(auth.has(data.id)).toBe(false);
      const user = { ...data, email_confirmed_at: '2026-11-21T00:00:00Z' };
      auth.set(data.id, user);
      return Response.json(user);
    }
    if (pathname !== '/rest/v1/rpc/load_demo') throw new Error('Unexpected query');
    return new Response(null, { status: 204 });
  }));
  return { auth, writes };
}

afterEach(() => vi.unstubAllGlobals());

const signIns = (writes) => writes.filter(({ pathname }) => pathname.startsWith('/auth/'));

test('creates missing sign-ins, loads the demo, and leaves the sign-ins alone on the second run', async () => {
  const { auth, writes } = stubSupabase();
  const log = vi.fn();
  await loadDemo({ env, log, demo });

  expect(signIns(writes).filter(({ method }) => method === 'PUT').map(({ pathname }) => pathname)).toEqual([`/auth/v1/admin/users/${pharmacist.id}`]);
  expect(signIns(writes).filter(({ method }) => method === 'POST')).toHaveLength(seed.length - 1);
  for (const account of seed) {
    expect(auth.get(account.id)).toMatchObject({
      email: account.email, password: env.REFLOW_DEMO_PASSWORD, email_confirm: true,
      app_metadata: { fake: true }, user_metadata: { fake: true },
    });
  }
  expect(auth.get(pharmacist.id).app_metadata.provider).toBe('email');
  expect(writes.at(-1)).toEqual({ method: 'POST', pathname: '/rest/v1/rpc/load_demo', data: {
    pharmacy: { id: pharmacist.pharmacy_id, name: 'Reflow Demo Pharmacy', fake: true },
    accounts: seed, demo,
  } });

  writes.length = 0;
  log.mockClear();
  await loadDemo({ env, log, demo });
  expect(signIns(writes)).toEqual([]);
  expect(log.mock.calls.flat()).toEqual([...seed.map(({ email }) => `${email}: up to date`), 'Demo: replace the data of these accounts with 2 rows']);

  await loadDemo({ env: { ...env, REFLOW_DEMO_PASSWORD: 'rotated-password-fixture' }, log, demo });
  expect(signIns(writes).map(({ method, data }) => [method, data.password])).toEqual(seed.map(() => ['PUT', 'rotated-password-fixture']));
});

test('--dry-run previews changes without sending any writes or logging secrets', async () => {
  const { writes } = stubSupabase();
  const log = vi.fn();
  await loadDemo({ dryRun: true, env, log, demo });
  expect(writes).toEqual([]);
  const output = log.mock.calls.flat().join('\n');
  expect(output).toContain('[dry run] pharmacist@reflow.test: set Auth password and metadata');
  expect(output).toContain('[dry run] patient@reflow.test: create Auth user');
  expect(output).toContain('[dry run] Demo: replace');
  expect(output).not.toContain(env.REFLOW_DEMO_PASSWORD);
  expect(output).not.toContain(env.SUPABASE_SERVICE_ROLE_KEY);
});

test('the saved demo holds only fictional accounts', () => {
  const saved = JSON.parse(readFileSync(new URL('../../supabase/seed/demo.json', import.meta.url), 'utf8'));
  expect(saved.fake).toBe(true);
  const ids = new Set(seed.map(({ id }) => id));
  for (const [table, rows] of Object.entries(saved.tables)) for (const row of rows) {
    for (const key of ['patient_id', 'caregiver_id', 'user_id', 'signed_by', 'approved_by']) {
      if (row[key]) expect(ids, `${table}.${key}`).toContain(row[key]);
    }
    if ('fake' in row) expect(row.fake, table).toBe(true);
    if ('photo_path' in row) expect(row.photo_path, table).toBeNull();
  }
});
