import { z } from 'zod';

export const chatListSchema = z.array(z.object({
  other: z.uuid(), name: z.string(), demo: z.boolean(), canSend: z.boolean(), unread: z.int().nonnegative(),
  lastAt: z.string().nullable(), lastText: z.string().nullable(), lastMine: z.boolean(),
}));
export type Chat = z.infer<typeof chatListSchema>[number];

export const threadSchema = z.object({
  messages: z.array(z.object({ id: z.uuid(), mine: z.boolean(), text: z.string(), sentAt: z.string(), read: z.boolean() })),
  more: z.boolean(),
});
export type ChatMessage = z.infer<typeof threadSchema>['messages'][number];
export type Thread = ({ kind: 'ready' } & z.infer<typeof threadSchema>) | { kind: 'gone' | 'unavailable' };

export const sendAnswerSchema = z.enum(['sent', 'too-many', 'closed', 'invalid']);
export type SendAnswer = z.infer<typeof sendAnswerSchema> | 'unavailable';

export const messageLimit = 2000;

export const unreadTotal = (chats: readonly Chat[]) => chats.reduce((total, chat) => total + chat.unread, 0);

// A newer copy of a message replaces the older one, so "read" stays current.
export function mergeMessages(known: readonly ChatMessage[], loaded: readonly ChatMessage[]) {
  const byId = new Map([...known, ...loaded].map((message) => [message.id, message]));
  return [...byId.values()].sort((a, b) => Date.parse(a.sentAt) - Date.parse(b.sentAt) || a.id.localeCompare(b.id));
}
