// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import Home from '../app/[lang]/page';

vi.mock('server-only', () => ({}));
vi.mock('../lib/patient-plan/server', () => ({ loadPatientPlan: async () => ({ kind: 'sign-in' }) }));

afterEach(cleanup);

test('renders Reflow as the home heading', async () => {
  render(await Home({ params: Promise.resolve({ lang: 'en' }) }));
  expect(screen.getByRole('heading', { name: 'Reflow' })).toBeTruthy();
});
