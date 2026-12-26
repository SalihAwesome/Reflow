// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import ChatPage from '../app/[lang]/chat/page';
import ConsoleChatPage from '../app/[lang]/console/chat/page';
import { ChatCount } from '../components/chat/count';
import { Conversation } from '../components/chat/conversation';
import { ChatLink } from '../components/chat/link';
import { PatientBoard } from '../components/monitoring/panels';
import { chatSend, chatThread } from '../lib/chat/actions';
import { chatCopy } from '../lib/chat/copy';
import { mergeMessages, type ChatMessage } from '../lib/chat/model';
import { siteCopy } from '../lib/shell/site-copy';
import { stockCopy } from '../lib/stock/copy';

const { request } = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('next/navigation', async (importOriginal) => ({
  ...await importOriginal<typeof import('next/navigation')>(), useRouter: () => ({ refresh: vi.fn() }),
}));
vi.mock('../lib/accounts/server', () => ({ requireRole: vi.fn() }));
vi.mock('../lib/supabase/session', () => ({ readSupabaseAccessToken: async () => 'session', requestSupabase: request }));

const other = '72000000-0000-4000-8000-000000000002';
const former = '72000000-0000-4000-8000-000000000003';
const at = (second: number) => `2026-12-25T10:00:0${second}+00:00`;
const message = (n: number, mine: boolean, text: string, read = true): ChatMessage =>
  ({ id: `72000000-0000-4000-9000-00000000000${n}`, mine, text, sentAt: at(n), read });
const chat = (values: object = {}) => ({
  other, name: 'Demo pharmacist', demo: false, canSend: true, unread: 0, lastAt: null, lastText: null, lastMine: false, ...values,
});

// What the database answers, by function name.
let database: Record<string, (body: Record<string, unknown>) => unknown>;
const called = (name: string) => request.mock.calls.filter(([path]) => path === '/rest/v1/rpc/' + name).map(([, body]) => body);
const thread = (...messages: ChatMessage[]) => () => ({ messages, more: false });
let visibility: DocumentVisibilityState;

beforeEach(() => {
  visibility = 'visible';
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
  database = { chat_list: () => [chat()], chat_messages: thread(), chat_send: () => 'sent', chat_read: () => null };
  request.mockReset().mockImplementation(async (path: string, body: Record<string, unknown>) =>
    Response.json(database[path.replace('/rest/v1/rpc/', '')](body)));
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

const settle = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const initial = (...messages: ChatMessage[]) => ({ kind: 'ready' as const, messages, more: false });
const open = (props: Partial<Parameters<typeof Conversation>[0]> = {}) =>
  render(<Conversation lang="en" other={other} name="Demo pharmacist" canSend initial={initial()} {...props} />);
const write = (text: string) => {
  fireEvent.change(screen.getByLabelText('Your message'), { target: { value: text } });
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
};

test('both languages have the same chat and stock texts', () => {
  for (const copy of [chatCopy, stockCopy]) expect(Object.keys(copy.ar)).toEqual(Object.keys(copy.en));
});

test('the privacy page says the same number of things in both languages', () => {
  const entries = (lang: 'en' | 'ar') => siteCopy[lang].privacy.sections.map(([, list]) => list.length);
  expect(entries('ar')).toEqual(entries('en'));
});

test('pages of messages join in the order of their times, each message once', () => {
  const [first, second, third] = [message(1, true, 'a'), message(2, false, 'b'), message(3, true, 'c')];
  expect(mergeMessages([third, second], [{ ...second, read: false }, first])).toEqual([first, { ...second, read: false }, third]);
});

test('a message that could not be sent stays with Try again and is sent with the same id', async () => {
  vi.useFakeTimers();
  database.chat_send = () => { throw new Error('offline'); };
  open();
  write('I feel dizzy');
  await settle();
  expect(screen.getByText('I feel dizzy')).toBeTruthy();
  expect(screen.getByRole('alert').textContent).toBe('Not sent. Check your connection.');

  database.chat_send = () => 'sent';
  database.chat_messages = (body) => ({ messages: [{ ...message(1, true, 'I feel dizzy'), id: called('chat_send')[0].message_id }], more: !body });
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  await settle();
  const sent = called('chat_send');
  expect(sent).toHaveLength(2);
  expect(sent[1]).toEqual(sent[0]);
  expect(screen.getAllByText('I feel dizzy')).toHaveLength(1);
  expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
});

test('the limit is explained', async () => {
  vi.useFakeTimers();
  database.chat_send = () => 'too-many';
  open();
  write('Hello');
  await settle();
  expect(screen.getByRole('alert').textContent).toBe(chatCopy.en.tooMany);
});

test('new messages load every 10 seconds while the page is visible, are announced politely and marked read', async () => {
  vi.useFakeTimers();
  open();
  visibility = 'hidden';
  await settle(30_000);
  expect(called('chat_messages')).toHaveLength(0);

  visibility = 'visible';
  database.chat_messages = thread(message(1, false, 'Take it at iftar', false));
  await settle(10_000);
  expect(called('chat_messages')).toHaveLength(1);
  const announced = document.querySelector('[aria-live="polite"]');
  expect(announced?.textContent).toBe('New message from Demo pharmacist: Take it at iftar');
  expect(called('chat_read')).toEqual([{ other, seen: at(1) }]);
});

test('a lost connection is said while the messages stay, and goes when it is back', async () => {
  vi.useFakeTimers();
  open({ initial: initial(message(1, false, 'Take it at iftar')) });
  database.chat_messages = () => { throw new Error('offline'); };
  await settle(10_000);
  expect(screen.getByRole('alert').textContent).toBe(chatCopy.en.loadError);
  expect(screen.getByText('Take it at iftar')).toBeTruthy();
  database.chat_messages = thread(message(1, false, 'Take it at iftar'));
  await settle(10_000);
  expect(screen.queryByRole('alert')).toBeNull();
});

test('every new message is announced, also when the words repeat', async () => {
  vi.useFakeTimers();
  open();
  const announced = () => document.querySelector('[aria-live="polite"]')!.firstElementChild;
  database.chat_messages = thread(message(1, false, 'OK'), message(2, false, 'Thanks'));
  await settle(10_000);
  expect(announced()?.textContent).toBe('New message from Demo pharmacist: OK. New message from Demo pharmacist: Thanks');
  database.chat_messages = thread(message(3, false, 'OK'));
  await settle(10_000);
  const first = announced();
  database.chat_messages = thread(message(4, false, 'OK'));
  await settle(10_000);
  expect(announced()).not.toBe(first);
  expect(announced()?.textContent).toBe('New message from Demo pharmacist: OK');
});

test('a pharmacist who is replaced loses the messages on the screen', async () => {
  vi.useFakeTimers();
  open({ initial: initial(message(1, false, 'Private')) });
  database.chat_messages = () => null;
  await settle(10_000);
  expect(screen.queryByText('Private')).toBeNull();
  expect(screen.getByRole('alert').textContent).toBe(chatCopy.en.gone);
  expect(screen.queryByLabelText('Your message')).toBeNull();
});

test('earlier messages load from the oldest one on the screen', async () => {
  vi.useFakeTimers();
  database.chat_messages = thread(message(1, true, 'Oldest'));
  open({ initial: { ...initial(message(2, true, 'Newer')), more: true } });
  fireEvent.click(screen.getByRole('button', { name: 'Show earlier messages' }));
  await settle();
  expect(called('chat_messages')[0]).toEqual({ other, before: at(2) });
  expect(screen.getAllByRole('listitem').map((item) => item.querySelector('p')?.textContent)).toEqual(['Oldest', 'Newer']);
  expect(screen.queryByRole('button', { name: 'Show earlier messages' })).toBeNull();
});

test('an earlier conversation can be read but not written in', () => {
  open({ canSend: false, initial: initial(message(1, true, 'Old')) });
  expect(screen.getByText('Old')).toBeTruthy();
  expect(screen.getByText(chatCopy.en.readOnly)).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Send' })).toBeNull();
});

test('the actions refuse what is not an id without asking the database', async () => {
  expect(await chatThread('x')).toEqual({ kind: 'gone' });
  expect(await chatSend(other, 'x', 'Hello')).toBe('invalid');
  expect(request).not.toHaveBeenCalled();
});

const patientPage = async (lang = 'en', query: { with?: string } = {}) =>
  render(await ChatPage({ params: Promise.resolve({ lang }), searchParams: Promise.resolve(query) }));

test.each(['en', 'ar'] as const)('without a pharmacist the %s chat says when it opens and where to get help', async (lang) => {
  database.chat_list = () => [];
  await patientPage(lang);
  expect(screen.getByText(chatCopy[lang].noPharmacist)).toBeTruthy();
  const emergency = within(screen.getByText(chatCopy[lang].emergency, { exact: false }));
  expect(emergency.getByRole('link', { name: chatCopy[lang].fastingHelp }).getAttribute('href'))
    .toBe((lang === 'ar' ? '/ar' : '') + '/daily/break-fast');
  expect(screen.queryByRole('textbox')).toBeNull();
});

test('the patient writes to their pharmacist and can open an earlier conversation', async () => {
  database.chat_list = () => [chat({ demo: true }), chat({ other: former, name: 'Former', demo: true, canSend: false, lastAt: at(1) })];
  await patientPage();
  expect(screen.getByText(chatCopy.en.demo)).toBeTruthy();
  expect(screen.getByLabelText('Your message')).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Former' }).getAttribute('href')).toBe('/chat?with=' + former);
  cleanup();
  await patientPage('en', { with: former });
  expect(screen.queryByLabelText('Your message')).toBeNull();
  expect(screen.getByRole('link', { name: chatCopy.en.currentLink })).toBeTruthy();
});

test('a chat that cannot load offers to try again', async () => {
  database.chat_list = () => { throw new Error('down'); };
  await patientPage();
  expect(screen.getByRole('alert').textContent).toBe(chatCopy.en.loadError);
  expect(screen.queryByText(chatCopy.en.noPharmacist)).toBeNull();
});

const consolePage = async (patient?: string) =>
  render(await ConsoleChatPage({ params: Promise.resolve({ lang: 'en' }), searchParams: Promise.resolve({ patient }) }));

test('the pharmacist sees their patients with unread counts and no other conversation', async () => {
  database.chat_list = () => [chat({ name: 'Patient A', unread: 2, lastText: 'See you', lastMine: true })];
  await consolePage();
  const list = within(screen.getByRole('list', { name: 'Patients' }));
  expect(list.getByRole('link').getAttribute('href')).toBe('/console/chat?patient=' + other);
  expect(list.getByText('New: 2')).toBeTruthy();
  expect(list.getByText('You: See you')).toBeTruthy();
  cleanup();
  await consolePage(former);
  expect(screen.getByRole('alert').textContent).toBe(chatCopy.en.notYourPatient);
  expect(called('chat_messages')).toHaveLength(0);
});

test('the console menu and the patient pages show how many messages are new', async () => {
  database.chat_list = () => [chat({ unread: 2 }), chat({ other: former, unread: 1 })];
  render(<ChatCount lang="en" />);
  expect(await screen.findByText('New: 3')).toBeTruthy();
  cleanup();
  render(<ChatLink lang="ar" chats={[chat({ unread: 4 })]} />);
  expect(screen.getByRole('link').getAttribute('href')).toBe('/ar/chat');
  expect(screen.getByText('جديد: ٤')).toBeTruthy();
});

test('the board links to the chat only for the pharmacist’s own patients', () => {
  const patient = (id: string, name: string) => ({ id, name, fake: true, phone: null, email: null, caseId: null, hasPlan: true, alerts: [] });
  render(<PatientBoard lang="en" patients={[patient(other, 'Mine'), patient(former, 'Not mine')]} chats={new Set([other])} />);
  expect(screen.getAllByRole('link', { name: 'Chat' }).map((link) => link.getAttribute('href'))).toEqual(['/console/chat?patient=' + other]);
});
