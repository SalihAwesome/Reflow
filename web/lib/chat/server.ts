import 'server-only';

import { readSupabaseAccessToken, requestSupabase } from '../supabase/session';
import { chatListSchema, sendAnswerSchema, threadSchema, type SendAnswer, type Thread } from './model';

async function call(name: string, body: object) {
  const token = await readSupabaseAccessToken();
  if (!token) throw new Error('Chat session missing');
  const response = await requestSupabase('/rest/v1/rpc/' + name, body, token);
  if (!response.ok) throw new Error('Chat request failed');
  return response;
}

// Null when the list could not load. The links and counts on other pages then stay away.
export async function loadChats() {
  try {
    return chatListSchema.parse(await (await call('chat_list', {})).json());
  } catch {
    return null;
  }
}

// The patients a pharmacist can write to.
export async function loadChatPatients() {
  return new Set((await loadChats())?.filter(({ canSend }) => canSend).map(({ other }) => other));
}

export async function loadThread(other: string, before?: string): Promise<Thread> {
  try {
    const thread = threadSchema.nullable().parse(await (await call('chat_messages', { other, before })).json());
    return thread ? { kind: 'ready', ...thread } : { kind: 'gone' };
  } catch {
    return { kind: 'unavailable' };
  }
}

export async function sendChat(other: string, id: string, message: string): Promise<SendAnswer> {
  try {
    return sendAnswerSchema.parse(await (await call('chat_send', { other, message_id: id, message })).json());
  } catch {
    return 'unavailable';
  }
}

export async function markChatRead(other: string, seen: string) {
  await call('chat_read', { other, seen }).catch(() => null);
}
