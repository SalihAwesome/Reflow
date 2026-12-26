'use server';

import { z } from 'zod';
import { unreadTotal, type SendAnswer, type Thread } from './model';
import { loadChats, loadThread, markChatRead, sendChat } from './server';

const id = z.uuid();
const time = z.iso.datetime({ offset: true }).optional();

export async function chatThread(other: string, before?: string): Promise<Thread> {
  return id.safeParse(other).success && time.safeParse(before).success ? loadThread(other, before) : { kind: 'gone' };
}

export async function chatSend(other: string, messageId: string, text: string): Promise<SendAnswer> {
  return id.safeParse(other).success && id.safeParse(messageId).success && typeof text === 'string'
    ? sendChat(other, messageId, text) : 'invalid';
}

export async function chatRead(other: string, seen: string) {
  if (id.safeParse(other).success && time.safeParse(seen).success) await markChatRead(other, seen);
}

export async function chatUnread() {
  const chats = await loadChats();
  return chats && unreadTotal(chats);
}
