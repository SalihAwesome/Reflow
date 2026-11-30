import { afterEach, expect, test, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { syncDemoAccounts } from '../../tools/demo-accounts.mjs';

const seed = JSON.parse(readFileSync(new URL('../../supabase/seed/demo-accounts.json', import.meta.url), 'utf8'));
const pharmacist = seed.find(({ email }) => email === 'pharmacist@reflow.test');
const patient = seed.find(({ email }) => email === 'patient@reflow.test');
const env = {
  SUPABASE_URL: 'https://supabase.invalid', SUPABASE_SERVICE_ROLE_KEY: 'service-key-fixture', REFLOW_DEMO_PASSWORD: 'password-fixture',
};

function stubSupabase() {
  const auth = new Map([[pharmacist.id, {
    id: pharmacist.id, email: pharmacist.email, app_metadata: { fake: true, provider: 'email' }, user_metadata: { fake: true },
    email_confirmed_at: '2026-11-21T00:00:00Z',
  }]]);
  const appUsers = new Map();
  const patients = new Map();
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
    const rows = pathname === '/rest/v1/app_users' ? appUsers : pathname === '/rest/v1/patients' ? patients : null;
    if (!rows) throw new Error('Unexpected query');
    if (method === 'GET') {
      const selected = rows.get(url.searchParams.get('id').slice(3));
      return Response.json(selected ? [selected] : []);
    }
    expect(method).toBe('POST');
    expect(url.searchParams.get('on_conflict')).toBe('id');
    rows.set(data.id, data);
    return new Response(null, { status: 201 });
  }));
  return { auth, appUsers, patients, writes };
}

afterEach(() => vi.unstubAllGlobals());

test('provisions missing demo accounts, updates the seeded password, and writes nothing on the second run', async () => {
  const { auth, appUsers, patients, writes } = stubSupabase();
  const log = vi.fn();
  await syncDemoAccounts({ env, log });

  expect(writes.filter(({ method }) => method === 'PUT')).toEqual([
    expect.objectContaining({ pathname: `/auth/v1/admin/users/${pharmacist.id}` }),
  ]);
  expect(writes.filter(({ pathname }) => pathname === '/auth/v1/admin/users')).toHaveLength(seed.length - 1);
  expect(writes.filter(({ pathname }) => pathname === '/rest/v1/app_users')).toHaveLength(seed.length);
  expect(writes.filter(({ pathname }) => pathname === '/rest/v1/patients')).toHaveLength(seed.filter(({ role }) => role === 'patient').length);
  for (const account of seed) {
    expect(auth.get(account.id)).toMatchObject({
      email: account.email, password: env.REFLOW_DEMO_PASSWORD, email_confirm: true,
      app_metadata: { fake: true }, user_metadata: { fake: true },
    });
    expect(appUsers.get(account.id)).toEqual({
      id: account.id, role: account.role, display_name: account.display_name, fake: true,
      pharmacy_id: account.pharmacy_id ?? null, licence_number: account.licence_number ?? null,
    });
  }
  expect(auth.get(pharmacist.id).app_metadata.provider).toBe('email');
  expect(patients.get(patient.id)).toEqual({ id: patient.id, pharmacy_id: pharmacist.pharmacy_id, language: 'ar', city: 'Doha', fake: true });
  patients.get(patient.id).language = 'en';

  writes.length = 0;
  log.mockClear();
  await syncDemoAccounts({ env, log });
  expect(writes).toEqual([]);
  expect(patients.get(patient.id).language).toBe('en');
  expect(log.mock.calls.flat()).toEqual(seed.map(({ email }) => `${email}: up to date`));

  await syncDemoAccounts({ env: { ...env, REFLOW_DEMO_PASSWORD: 'rotated-password-fixture' }, log });
  expect(writes.map(({ method, data }) => [method, data.password])).toEqual(seed.map(() => ['PUT', 'rotated-password-fixture']));
});

test('--dry-run previews changes without sending any writes or logging secrets', async () => {
  const { writes } = stubSupabase();
  const log = vi.fn();
  await syncDemoAccounts({ dryRun: true, env, log });
  expect(writes).toEqual([]);
  const output = log.mock.calls.flat().join('\n');
  expect(output).toContain('[dry run] pharmacist@reflow.test: set Auth password and metadata, upsert app user');
  expect(output).toContain('[dry run] patient@reflow.test: create Auth user, upsert app user, insert patient profile');
  expect(output).not.toContain(env.REFLOW_DEMO_PASSWORD);
  expect(output).not.toContain(env.SUPABASE_SERVICE_ROLE_KEY);
});
