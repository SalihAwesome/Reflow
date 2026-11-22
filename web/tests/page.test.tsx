// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import Home from '../app/[lang]/page';

afterEach(cleanup);

test('renders Reflow as the home heading', async () => {
  render(await Home({ params: Promise.resolve({ lang: 'en' }) }));
  expect(screen.getByRole('heading', { name: 'Reflow' })).toBeTruthy();
});
