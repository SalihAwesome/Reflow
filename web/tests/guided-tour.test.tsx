// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import Link from 'next/link';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { HomeTourReplay, TourLaunch, tourStorageKey } from '../components/tour/launch';

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false })));
  vi.stubGlobal('innerWidth', 1000);
  vi.stubGlobal('innerHeight', 800);
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    return new DOMRect(this.dataset.tour === 'profile' ? 450 : 48, 60, 60, 40);
  });
});

afterEach(() => {
  cleanup();
  history.replaceState(null, '', '/');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function Welcome({ replay = false }: { replay?: boolean }) {
  return <>
    <h1 data-tour="home-title">Reflow</h1>
    <Link data-tour="patient-access" href="/profile">Open Profile</Link>
    <TourLaunch id="welcome" lang="en" replay={replay} />
  </>;
}

test('follows the tour order, skipping a missing target, and supports Back, Next and tapping the backdrop', async () => {
  render(<Welcome />);
  const welcome = await screen.findByRole('heading', { name: 'Welcome to Reflow' });
  expect(document.activeElement).toBe(welcome);
  expect(screen.getByRole('button', { name: 'Back' })).toHaveProperty('disabled', true);
  expect(screen.getByText('Step 1 of 2')).toBeTruthy();
  expect(screen.getByRole('status').textContent).toMatch(/pharmacist-reviewed/);
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  expect(await screen.findByText('Step 2 of 2')).toBeTruthy();
  expect(screen.getByRole('heading', { name: 'Get started here' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Back' }));
  expect(await screen.findByText('Step 1 of 2')).toBeTruthy();
  fireEvent.click(screen.getByRole('dialog'));
  expect(await screen.findByText('Step 2 of 2')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Done' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(localStorage.getItem(tourStorageKey('welcome'))).toBe('complete');
});

test('Skip persists independently, replay restarts, arrow keys navigate, and Escape restores focus', async () => {
  const first = render(<Welcome replay />);
  await screen.findByText('Step 1 of 2');
  fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
  expect(localStorage.getItem(tourStorageKey('welcome'))).toBe('complete');
  expect(localStorage.getItem(tourStorageKey('patient'))).toBeNull();
  first.unmount();
  render(<Welcome replay />);
  const replay = screen.getByRole('button', { name: 'Show me the tour again' });
  await new Promise((resolve) => requestAnimationFrame(resolve));
  expect(screen.queryByRole('dialog')).toBeNull();
  replay.focus();
  fireEvent.click(replay);
  await screen.findByText('Step 1 of 2');
  fireEvent.keyDown(document, { key: 'ArrowRight' });
  await screen.findByText('Step 2 of 2');
  fireEvent.keyDown(document, { key: 'ArrowLeft' });
  await screen.findByText('Step 1 of 2');
  const done = screen.getByRole('button', { name: 'Next' });
  done.focus();
  fireEvent.keyDown(done, { key: 'Tab' });
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Skip' }));
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(document.activeElement).toBe(replay);
});

test.each(['patient', 'welcome'] as const)('Profile replay opens the %s tour even after it was completed', async (id) => {
  const profile = render(<HomeTourReplay id={id} lang="en" />);
  const href = screen.getByRole('link', { name: 'Show me the tour again' }).getAttribute('href')!;
  profile.unmount();
  localStorage.setItem(tourStorageKey(id), 'complete');
  history.replaceState(null, '', href);
  render(<><button data-tour={id === 'patient' ? 'profile' : 'home-title'}>Reflow</button><TourLaunch id={id} lang="en" /></>);
  await screen.findByText('Step 1 of 1');
  expect(location.hash).toBe('');
});

test.each([['en', 'ltr', 528], ['ar', 'rtl', 568]] as const)(
  'places the %s bubble and arrow on the logical side of its target',
  async (lang, direction, inset) => {
    render(<><button data-tour="profile">Open Profile</button><TourLaunch id="patient" lang={lang} /></>);
    const dialog = await screen.findByRole('dialog', { name: lang === 'en' ? 'Profile' : 'الملف الشخصي' });
    const position = dialog.querySelector<HTMLElement>('[data-side]')!;
    expect(dialog.dir).toBe(direction);
    expect(position.dataset.side).toBe('inline-end');
    expect(position.style.insetInlineStart).toBe(inset + 'px');
  },
);

test('reduced motion uses fades and skips a hidden target', async () => {
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true })));
  render(<>
    <button data-tour="plan-tracker" hidden>Hidden tracker</button>
    <button data-tour="devices-tab">Open Band</button>
    <button data-tour="profile">Open Profile</button>
    <TourLaunch id="patient" lang="en" />
  </>);
  const dialog = await screen.findByRole('dialog', { name: 'Band' });
  expect(within(dialog).getByText('Step 1 of 2')).toBeTruthy();
  await waitFor(() => expect(dialog.querySelector('[data-motion="fade"]')).toBeTruthy());
  const guide = dialog.querySelector<HTMLElement>('[data-motion="fade"]')!;
  expect(['', 'none']).toContain(guide.style.transform);
  fireEvent.click(within(dialog).getByRole('button', { name: 'Next' }));
  expect(await screen.findByRole('dialog', { name: 'Profile' })).toBeTruthy();
  expect(dialog.querySelector('[data-motion="bounce"]')).toBeNull();
});
