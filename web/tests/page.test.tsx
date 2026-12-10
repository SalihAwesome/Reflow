// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import Home from '../app/[lang]/page';

vi.mock('server-only', () => ({}));
vi.mock('../lib/patient-plan/server', () => ({ loadPatientPlan: async () => ({ kind: 'sign-in' }) }));

afterEach(cleanup);

test('the start page explains the app and leads to sign-up and sign-in', async () => {
  render(await Home({ params: Promise.resolve({ lang: 'en' }) }));
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Your medicines in Ramadan, planned with your pharmacist');
  expect(screen.getByRole('link', { name: 'Get started' }).getAttribute('href')).toBe('/profile?step=sign-up');
  expect(screen.getByRole('link', { name: 'I already have an account' }).getAttribute('href')).toBe('/profile');
  expect(screen.getByText('Example')).toBeTruthy();
});
