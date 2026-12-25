import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, History } from 'lucide-react';
import { Conversation } from '../../../../components/chat/conversation';
import { UnreadBadge } from '../../../../components/chat/count';
import { ChatDemoNotice, ChatLoadError } from '../../../../components/chat/notices';
import { ShellFrame } from '../../../../components/shell/frame';
import { requireRole } from '../../../../lib/accounts/server';
import { chatCopy } from '../../../../lib/chat/copy';
import { loadChats, loadThread } from '../../../../lib/chat/server';
import { historyCopy } from '../../../../lib/daily-use/history-copy';
import { consoleChatHref, isShellLanguage, recordHref } from '../../../../lib/shell/routes';
import { pageMetadata } from '../../../../lib/shell/page-metadata';

export const generateMetadata = pageMetadata('/console/chat');

const panel = 'rounded-panel border border-line bg-surface p-4 text-body';
const link = 'inline-flex min-h-tap items-center gap-2 text-ui font-semibold text-brand underline underline-offset-4';

export default async function ConsoleChatPage({ params, searchParams }: {
  params: Promise<{ lang: string }>; searchParams?: Promise<{ patient?: string | string[] }>;
}) {
  const { lang } = await params;
  if (!isShellLanguage(lang)) notFound();
  await requireRole(lang, 'messages');
  const wanted = (await searchParams)?.patient;
  const chats = await loadChats();
  const selected = chats?.find(({ other }) => other === wanted);
  const thread = selected ? await loadThread(selected.other) : null;
  const copy = chatCopy[lang];

  return <ShellFrame lang={lang} screen="console"
    alternateHref={consoleChatHref(lang === 'en' ? 'ar' : 'en', selected?.other)} consolePage="messages"
    consoleViewer={chats ? 'pharmacist' : undefined}>
    <div className="space-y-4">
      <h1 className="text-title font-bold">{copy.pharmacistTitle}</h1>
      {chats?.some(({ demo }) => demo) && <ChatDemoNotice lang={lang} />}
      {!chats && <ChatLoadError href={consoleChatHref(lang)} lang={lang} />}
      {selected && thread ? <>
        <Link href={consoleChatHref(lang)} prefetch={false} className={link}>
          <ArrowLeft size={18} aria-hidden="true" className="directional-icon shrink-0" />{copy.back}
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-section font-bold wrap-anywhere"><bdi>{selected.name}</bdi></h2>
          <Link href={recordHref(lang, selected.other)} prefetch={false} className={link}>
            <History size={18} aria-hidden="true" className="shrink-0" />{historyCopy[lang].record}
          </Link>
        </div>
        <Conversation key={selected.other} lang={lang} other={selected.other} name={selected.name} canSend={selected.canSend} initial={thread} />
      </> : chats && <>
        {wanted && <p role="alert" className={panel}>{copy.notYourPatient}</p>}
        {chats.length ? <ul aria-label={copy.patients} className="grid gap-3">
          {chats.map((chat) => <li key={chat.other}>
            <Link href={consoleChatHref(lang, chat.other)} prefetch={false}
              className="press-feedback flex min-h-tap items-center gap-3 rounded-panel border border-line bg-surface p-4 hover:border-brand active:bg-brand-soft">
              <span className="min-w-0 flex-1">
                <span className="block text-body font-semibold wrap-anywhere"><bdi>{chat.name}</bdi></span>
                {chat.lastText && <span dir="auto" className="block truncate text-ui text-muted-ink">
                  {chat.lastMine ? copy.lastYou({ text: chat.lastText }) : chat.lastText}
                </span>}
              </span>
              {chat.unread > 0 && <UnreadBadge count={chat.unread} lang={lang} />}
            </Link>
          </li>)}
        </ul> : <p className={panel}>{copy.noPatients}</p>}
      </>}
    </div>
  </ShellFrame>;
}
