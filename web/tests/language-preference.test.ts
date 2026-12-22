import { NextRequest } from 'next/server';
import { expect, test, vi } from 'vitest';
import { proxy } from '../proxy';

vi.mock('server-only', () => ({}));

const origin = 'http://localhost';

test('launches an app with a saved Arabic choice in Arabic', async () => {
  const request = new NextRequest(origin, { headers: { cookie: 'reflow-language=ar' } });
  expect((await proxy(request)).headers.get('location')).toBe(origin + '/ar');
});

test('switches explicitly to English after an Arabic preference', async () => {
  const request = new NextRequest(origin + '/profile?language=en', { headers: { cookie: 'reflow-language=ar' } });
  const response = await proxy(request);
  expect(response.headers.get('location')).toBe(origin + '/profile');
  expect(response.cookies.get('reflow-language')?.value).toBe('en');
  expect((await proxy(new NextRequest(origin + '/profile', { headers: { cookie: 'reflow-language=en' } })))
    .headers.get('location')).toBeNull();
});

test('keeps the language redirect away from API and server-action requests', async () => {
  const headers = { cookie: 'reflow-language=ar' };
  expect((await proxy(new NextRequest(origin + '/api/clock', { headers }))).headers.get('location')).toBeNull();
  expect((await proxy(new NextRequest(origin + '/profile', { headers, method: 'POST' }))).headers.get('location')).toBeNull();
});

test('switches the language of a console page that has no patient screen', async () => {
  const response = await proxy(new NextRequest(origin + '/ar/console/reports?language=en'));
  expect(response.headers.get('location')).toBe(origin + '/console/reports');
});
