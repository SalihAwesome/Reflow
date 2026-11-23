import { NextRequest } from 'next/server';
import { expect, test } from 'vitest';
import { proxy } from '../proxy';

const origin = 'http://localhost';

test('launches an app with a saved Arabic choice in Arabic', () => {
  const request = new NextRequest(origin, { headers: { cookie: 'reflow-language=ar' } });
  expect(proxy(request).headers.get('location')).toBe(origin + '/ar');
});

test('switches explicitly to English after an Arabic preference', () => {
  const request = new NextRequest(origin + '/profile?language=en', { headers: { cookie: 'reflow-language=ar' } });
  const response = proxy(request);
  expect(response.headers.get('location')).toBe(origin + '/profile');
  expect(response.cookies.get('reflow-language')?.value).toBe('en');
  expect(proxy(new NextRequest(origin + '/profile', { headers: { cookie: 'reflow-language=en' } }))
    .headers.get('location')).toBeNull();
});

test('keeps the language redirect away from API and server-action requests', () => {
  const headers = { cookie: 'reflow-language=ar' };
  expect(proxy(new NextRequest(origin + '/api/clock', { headers })).headers.get('location')).toBeNull();
  expect(proxy(new NextRequest(origin + '/profile', { headers, method: 'POST' })).headers.get('location')).toBeNull();
});
