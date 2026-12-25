import Link from 'next/link';
import { ChevronRight, MessageSquare } from 'lucide-react';
import { chatCopy } from '../../lib/chat/copy';
import { unreadTotal, type Chat } from '../../lib/chat/model';
import { chatHref, type ShellLanguage } from '../../lib/shell/routes';
import { UnreadBadge } from './count';

export function ChatLink({ chats, lang }: { chats: Chat[] | null; lang: ShellLanguage }) {
  const unread = unreadTotal(chats ?? []);
  return <Link href={chatHref(lang)} prefetch={false}
    className="press-feedback flex min-h-tap items-center gap-3 rounded-panel border border-line bg-surface p-4 text-body font-semibold hover:border-brand active:bg-brand-soft">
    <MessageSquare size={22} aria-hidden="true" className="shrink-0 text-brand" />
    <span className="min-w-0 flex-1">{chatCopy[lang].link}</span>
    {unread > 0 && <UnreadBadge count={unread} lang={lang} />}
    <ChevronRight size={20} aria-hidden="true" className="directional-icon shrink-0 text-brand" />
  </Link>;
}
