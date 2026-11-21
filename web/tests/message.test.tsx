// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import { Message, renderTemplate } from '../lib/messages';

afterEach(cleanup);

test('renders typed values from the English and Arabic template catalogs', () => {
  render(<Message id="format.minutes" params={{ minutes: 2 }} lang="en" />);
  expect(screen.getByText('2 min')).toBeTruthy();
  expect(renderTemplate('format.minutes', { minutes: 2 }, 'ar')).toBe('٢ د');
});

test('rejects an ID absent from the template catalog and rejects mismatched parameters', () => {
  expect(() => Message({ id: 'missing.template', params: {}, lang: 'en' })).toThrow(/unknown template/i);
  expect(() => renderTemplate('format.minutes', { hours: 2 }, 'en')).toThrow(/parameter/i);
});
