import { NextRequest } from 'next/server';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { proxy } from '../proxy';

vi.mock('server-only', () => ({}));

const origin = 'http://localhost';
const fetchMock = vi.fn<(url: URL, init: RequestInit) => Promise<Response>>();
const renewed = { access_token: 'new-access', refresh_token: 'new-refresh', expires_in: 3600 };

function request(path: string, cookie = 'reflow-refresh-token=old-refresh', init: { method?: string } = {}) {
  return new NextRequest(origin + path, { ...init, headers: { cookie } });
}

// What the page, action or route handler behind the proxy reads.
const forwardedCookie = (response: Response) => response.headers.get('x-middleware-request-cookie');

beforeEach(() => {
  vi.stubEnv('SUPABASE_URL', 'https://supabase.invalid');
  vi.stubEnv('SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_test');
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockReset().mockImplementation(async () => Response.json(renewed));
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

test.each([['a page', '/plan', 'GET'], ['a server action', '/daily', 'POST'], ['an API route', '/api/monitor', 'GET']])(
  'renews an expired session for %s and lets the same request use it', async (_name, path, method) => {
    const response = await proxy(request(path, undefined, { method }));
    const [url, init] = fetchMock.mock.calls[0];
    expect(url.pathname + url.search).toBe('/auth/v1/token?grant_type=refresh_token');
    expect(JSON.parse(String(init.body))).toEqual({ refresh_token: 'old-refresh' });
    expect(forwardedCookie(response)).toContain('reflow-access-token=new-access');
    expect(response.cookies.get('reflow-access-token')).toMatchObject({ value: 'new-access', httpOnly: true, sameSite: 'lax', maxAge: 3540 });
    expect(response.cookies.get('reflow-refresh-token')).toMatchObject({ value: 'new-refresh', httpOnly: true, maxAge: 30 * 24 * 60 * 60 });
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
  });

test('keeps the renewed session when the same request is redirected to Arabic', async () => {
  const response = await proxy(request('/plan', 'reflow-refresh-token=old-refresh; reflow-language=ar'));
  expect(response.headers.get('location')).toBe(origin + '/ar/plan');
  expect(response.cookies.get('reflow-access-token')?.value).toBe('new-access');
  expect(response.cookies.get('reflow-refresh-token')?.value).toBe('new-refresh');
});

test.each([400, 401, 403])('ends the session when Supabase refuses the token with %s', async (status) => {
  fetchMock.mockResolvedValueOnce(new Response(null, { status }));
  const response = await proxy(request('/plan'));
  for (const name of ['reflow-access-token', 'reflow-refresh-token']) {
    expect(response.cookies.get(name)?.value).toBe('');
    expect(response.headers.get('set-cookie')).toMatch(new RegExp(name + '=;[^,]*Expires=Thu, 01 Jan 1970'));
  }
});

test.each([['a network error', null], ['a rate limit', 429], ['an outage', 503]])('keeps the session for the next request after %s', async (_name, status) => {
  if (status) fetchMock.mockResolvedValueOnce(new Response(null, { status }));
  else fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'));
  const response = await proxy(request('/plan'));
  expect(response.headers.get('set-cookie')).toBeNull();
});

test.each([['a signed-out visitor', ''], ['a session that still works', 'reflow-access-token=current; reflow-refresh-token=old-refresh']])(
  'asks Supabase nothing for %s', async (_name, cookie) => {
    const response = await proxy(request('/plan', cookie));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(response.headers.get('set-cookie')).toBeNull();
  });
