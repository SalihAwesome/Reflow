// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import Home from '../app/page';

afterEach(cleanup);

test('renders the Reflow placeholder as the page heading', () => {
  render(<Home />);
  expect(screen.getByRole('heading', { name: 'Reflow' })).toBeTruthy();
});
