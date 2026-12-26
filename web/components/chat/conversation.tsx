'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { chatRead, chatSend, chatThread } from '../../lib/chat/actions';
import { chatCopy } from '../../lib/chat/copy';
import { mergeMessages, messageLimit, type ChatMessage, type SendAnswer, type Thread } from '../../lib/chat/model';
import { useWhileVisible } from '../../lib/chat/visible';
import type { ShellLanguage } from '../../lib/shell/routes';
import { cn } from '../../lib/utils';
import { Button } from '../ui/button';
import { EmergencyLine } from './notices';

type Outgoing = { id: string; text: string; problem?: Exclude<SendAnswer, 'sent'> };

const problems = { unavailable: 'notSent', 'too-many': 'tooMany', closed: 'closed', invalid: 'invalid' } as const;
const bubble = 'max-w-5/6 rounded-panel border px-3 py-2 text-body whitespace-pre-wrap wrap-anywhere';

export function Conversation({ lang, other, name, canSend, initial }: {
  lang: ShellLanguage; other: string; name: string; canSend: boolean; initial: Thread;
}) {
  const copy = chatCopy[lang];
  const [messages, setMessages] = useState<ChatMessage[]>(initial.kind === 'ready' ? initial.messages : []);
  const [more, setMore] = useState(initial.kind === 'ready' && initial.more);
  const [failure, setFailure] = useState(initial.kind === 'ready' ? null : initial.kind);
  const [outgoing, setOutgoing] = useState<Outgoing[]>([]);
  const [draft, setDraft] = useState('');
  const [announcement, setAnnouncement] = useState({ id: '', text: '' });
  // What the screen holds, for work that finishes after a later render.
  const held = useRef(messages);
  const list = useRef<HTMLDivElement>(null);
  const waiting = outgoing.filter(({ id }) => !messages.some((message) => message.id === id));
  const newest = waiting.at(-1)?.id ?? messages.at(-1)?.id;

  function show(next: ChatMessage[]) {
    held.current = next;
    setMessages(next);
  }

  function markRead(shown: readonly ChatMessage[]) {
    const newest = shown.at(-1);
    if (newest && document.visibilityState === 'visible' && shown.some((message) => !message.mine && !message.read)) {
      // Up to the newest one on screen, because another can have arrived since.
      void chatRead(other, newest.sentAt).catch(() => undefined);
    }
  }

  async function refresh() {
    const thread = await chatThread(other).catch(() => ({ kind: 'unavailable' as const }));
    if (thread.kind === 'gone') {
      show([]);
      setFailure('gone');
      return;
    }
    // The messages stay, but the person must know that a new one can't arrive.
    if (thread.kind !== 'ready') return setFailure('unavailable');
    const known = new Set(held.current.map(({ id }) => id));
    const incoming = thread.messages.filter((message) => !message.mine && !known.has(message.id));
    // More than a page arrived since the last look. Start again from the newest, so no hole stays in the list.
    const hole = thread.more && known.size > 0 && !thread.messages.some(({ id }) => known.has(id));
    if (hole || known.size === 0) setMore(thread.more);
    show(mergeMessages(hole ? [] : held.current, thread.messages));
    setFailure(null);
    if (incoming.length) setAnnouncement({
      id: incoming.at(-1)!.id, text: incoming.map(({ text }) => copy.newMessage({ name, text })).join('. '),
    });
    markRead(thread.messages);
  }

  async function showEarlier() {
    const thread = await chatThread(other, held.current[0]?.sentAt).catch(() => null);
    if (thread?.kind !== 'ready') return;
    setMore(thread.more);
    show(mergeMessages(held.current, thread.messages));
  }

  async function send({ id, text }: Outgoing) {
    setOutgoing((all) => [...all.filter((entry) => entry.id !== id), { id, text }]);
    const answer = await chatSend(other, id, text).catch(() => 'unavailable' as const);
    if (answer === 'sent') await refresh();
    else setOutgoing((all) => all.map((entry) => entry.id === id ? { ...entry, problem: answer } : entry));
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!draft.trim()) return;
    setDraft('');
    void send({ id: crypto.randomUUID(), text: draft.trim() });
  }

  useEffect(() => { markRead(held.current); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useWhileVisible(() => { void refresh(); });
  useEffect(() => { if (list.current) list.current.scrollTop = list.current.scrollHeight; }, [newest]);

  const times = new Intl.DateTimeFormat(lang === 'ar' ? 'ar-QA-u-nu-arab' : 'en-QA', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Qatar',
  });

  return <section aria-label={copy.conversationWith({ name })} className="space-y-3">
    {/* A new child each time, so the same words twice are read twice. */}
    <p className="sr-only" aria-live="polite"><span key={announcement.id}>{announcement.text}</span></p>
    {failure && <p role="alert" className="rounded-panel border border-line bg-surface p-4 text-body">
      {failure === 'gone' ? copy.gone : copy.loadError}
    </p>}
    {failure !== 'gone' && <div ref={list} tabIndex={0} role="group" aria-label={copy.conversationWith({ name })}
      className="max-h-120 space-y-3 overflow-y-auto rounded-panel border border-line bg-surface p-3">
      {more && <Button variant="inverse" onClick={() => void showEarlier()} className="w-full border border-line">{copy.earlier}</Button>}
      {!failure && !messages.length && !waiting.length && <p className="text-body text-muted-ink">{copy.empty}</p>}
      <ol className="space-y-3">
        {messages.map((message) => <li key={message.id} className={cn('flex flex-col gap-1', message.mine ? 'items-end' : 'items-start')}>
          <span className="text-caption font-semibold text-muted-ink"><bdi>{message.mine ? copy.you : name}</bdi></span>
          <p dir="auto" className={cn(bubble, message.mine ? 'border-brand bg-brand-soft' : 'border-line bg-paper')}>{message.text}</p>
          <span className="text-caption text-muted-ink">
            <time dateTime={message.sentAt} suppressHydrationWarning>{times.format(new Date(message.sentAt))}</time>
            {message.mine && message.read && <> · {copy.read}</>}
          </span>
        </li>)}
        {waiting.map((entry) => <li key={entry.id} className="flex flex-col items-end gap-1">
          <span className="text-caption font-semibold text-muted-ink">{copy.you}</span>
          <p dir="auto" className={cn(bubble, 'border-dashed border-muted-ink/70 bg-paper')}>{entry.text}</p>
          {entry.problem ? <span className="flex flex-wrap items-center justify-end gap-2 text-caption text-red-ink">
            <span role="alert">{copy[problems[entry.problem]]}</span>
            <Button variant="inverse" onClick={() => void send(entry)} className="border border-line">{copy.retry}</Button>
          </span> : <span className="text-caption text-muted-ink">{copy.sending}</span>}
        </li>)}
      </ol>
    </div>}
    {failure !== 'gone' && <EmergencyLine lang={lang} />}
    {failure !== 'gone' && (canSend ? <form onSubmit={submit} className="space-y-2">
      <label className="grid gap-1.5 text-body font-semibold">
        {copy.box}
        <textarea value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={messageLimit} rows={3} dir="auto"
          className="w-full min-w-0 rounded-control border border-muted-ink/70 bg-paper px-3 py-2 text-body font-normal text-ink focus:border-brand" />
      </label>
      <Button type="submit" disabled={!draft.trim()} className="w-full text-body">{copy.send}</Button>
    </form> : <p className="text-body text-muted-ink">{copy.readOnly}</p>)}
  </section>;
}
