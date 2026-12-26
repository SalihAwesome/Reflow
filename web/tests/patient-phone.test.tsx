// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { PhoneForm } from '../components/accounts/phone';
import { accountCopy } from '../lib/accounts/copy';
import { loadMyPhone } from '../lib/accounts/my-phone';

const { request } = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../lib/supabase/session', () => ({ readSupabaseAccessToken: async () => 'session', requestSupabase: request }));

beforeEach(() => { request.mockReset().mockImplementation(async () => Response.json('saved')); });
afterEach(cleanup);

function save(value: string) {
  fireEvent.change(screen.getByLabelText('Phone number (optional)'), { target: { value } });
  fireEvent.click(screen.getByRole('button', { name: 'Save number' }));
}

test('the patient reads who sees the number and saves it in Latin digits', async () => {
  render(<PhoneForm lang="en" phone={null} />);
  expect(screen.getByText(accountCopy.en.myPhone.why)).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Remove number' })).toBeNull();
  save('+٩٧٤ ٥٠٠٠-٠٠٠٠');
  expect((await screen.findByRole('status')).textContent).toBe('Your number is saved.');
  expect(request).toHaveBeenCalledWith('/rest/v1/rpc/set_my_phone', { new_phone: '+97450000000' }, 'session');
});

test.each(['', 'call me', '12345'])('"%s" is not a number', async (value) => {
  render(<PhoneForm lang="en" phone={null} />);
  save(value);
  expect((await screen.findByRole('alert')).textContent).toBe(accountCopy.en.myPhone.invalid);
  expect(request).not.toHaveBeenCalled();
});

test('the patient removes the number', async () => {
  render(<PhoneForm lang="en" phone="+97450000000" />);
  fireEvent.click(screen.getByRole('button', { name: 'Remove number' }));
  expect((await screen.findByRole('status')).textContent).toBe('Your number is removed.');
  expect(request).toHaveBeenCalledWith('/rest/v1/rpc/set_my_phone', { new_phone: '' }, 'session');
});

test('a demo account learns that it cannot store a number', async () => {
  request.mockImplementation(async () => Response.json('demo'));
  render(<PhoneForm lang="en" phone={null} />);
  save('50000000');
  expect((await screen.findByRole('alert')).textContent).toBe(accountCopy.en.myPhone.demo);
});

test('a number that cannot load is not shown as missing', async () => {
  request.mockImplementation(async () => new Response(null, { status: 500 }));
  expect(await loadMyPhone()).toBeNull();
  request.mockImplementation(async () => Response.json(null));
  expect(await loadMyPhone()).toEqual({ number: null });
});
