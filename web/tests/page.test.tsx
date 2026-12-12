// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import Home from '../app/[lang]/page';

vi.mock('server-only', () => ({}));
vi.mock('../lib/patient-plan/server', () => ({ loadPatientPlan: async () => ({ kind: 'sign-in' }) }));

afterEach(cleanup);

test('the start page explains the app and leads to sign-up and sign-in', async () => {
  render(await Home({ params: Promise.resolve({ lang: 'en' }) }));
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Plan your Ramadan medicines with your pharmacist');
  expect(screen.getByRole('link', { name: 'Get started' }).getAttribute('href')).toBe('/profile?step=sign-up');
  expect(screen.getByRole('link', { name: 'I already have an account' }).getAttribute('href')).toBe('/profile');
  expect(screen.getByText('Example')).toBeTruthy();
});

test.each([['en', 'Take a tour'], ['ar', 'جولة تعريفية']])('the %s start page offers a tour without blocking access', async (lang, label) => {
  const bounds = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect')
    .mockReturnValue(new DOMRect(60, 70, 240, 90));
  try {
    render(await Home({ params: Promise.resolve({ lang }) }));
    await new Promise((resolve) => requestAnimationFrame(resolve));
    expect(screen.queryByRole('dialog')).toBeNull();
    const launch = screen.getByRole('button', { name: label });
    launch.focus();
    fireEvent.click(launch);
    const dialog = await screen.findByRole('dialog');
    await waitFor(() => expect(dialog.querySelector('[data-tour-highlight="home-title"]')).toBeTruthy());
    fireEvent.keyDown(document, { key: 'End' });
    await waitFor(() => expect(dialog.querySelector('[data-tour-highlight="patient-access"]')).toBeTruthy());
    fireEvent.keyDown(document, { key: 'Home' });
    await waitFor(() => expect(dialog.querySelector('[data-tour-highlight="home-title"]')).toBeTruthy());
    const forward = lang === 'ar' ? 'ArrowLeft' : 'ArrowRight';
    fireEvent.keyDown(document, { key: forward });
    await waitFor(() => expect(dialog.querySelector('[data-tour-highlight="language"]')).toBeTruthy());
    fireEvent.keyDown(document, { key: forward });
    const help = await within(dialog).findByRole('link', { name: lang === 'ar' ? 'مساعدة الصائم' : 'Fasting help' }, { timeout: 5000 });
    expect(help.closest('[role="dialog"]')).toBe(dialog);
    expect(help.getAttribute('href')).toBe(lang === 'ar' ? '/ar/daily/break-fast' : '/daily/break-fast');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(document.activeElement).toBe(launch);
    fireEvent.click(launch);
    expect(await screen.findByRole('dialog')).toBeTruthy();
  } finally {
    bounds.mockRestore();
  }
});
