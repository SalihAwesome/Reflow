import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Conversation } from '../../../components/chat/conversation';
import { ChatDemoNotice, ChatLoadError, EmergencyLine } from '../../../components/chat/notices';
import { ShellFrame } from '../../../components/shell/frame';
import { PageHeader } from '../../../components/shell/page-header';
import { requireRole } from '../../../lib/accounts/server';
import { chatCopy } from '../../../lib/chat/copy';
import { loadChats, loadThread } from '../../../lib/chat/server';
import { chatHref, isShellLanguage } from '../../../lib/shell/routes';
import { pageMetadata } from '../../../lib/shell/page-metadata';

export const generateMetadata = pageMetadata('/chat');

const link = 'inline-flex min-h-tap items-center text-body font-semibold text-brand-deep underline underline-offset-4';

export default async function ChatPage({ params, searchParams }: {
  params: Promise<{ lang: string }>; searchParams?: Promise<{ with?: string | string[] }>;
}) {
  const { lang } = await params;
  if (!isShellLanguage(lang)) notFound();
  await requireRole(lang, 'chat');
  const wanted = (await searchParams)?.with;
  const chats = await loadChats();
  const current = chats?.find(({ canSend }) => canSend);
  const selected = chats?.find(({ other }) => other === wanted) ?? current;
  const earlier = chats?.filter((chat) => !chat.canSend && chat !== selected) ?? [];
  const thread = selected ? await loadThread(selected.other) : null;
  const copy = chatCopy[lang];

  return <ShellFrame lang={lang} screen="home" alternateHref={chatHref(lang === 'en' ? 'ar' : 'en', selected?.other)} inbox>
    <div className="space-y-4">
      <PageHeader lang={lang} title={copy.patientTitle} />
      {chats?.some(({ demo }) => demo) && <ChatDemoNotice lang={lang} />}
      {!chats && <ChatLoadError href={chatHref(lang)} lang={lang} />}
      {chats && !current && <p className="rounded-panel border border-line bg-surface p-4 text-body">{copy.noPharmacist}</p>}
      {selected && thread ? <>
        {current && selected !== current && <Link href={chatHref(lang)} className={link}>{copy.currentLink}</Link>}
        <h2 className="text-section font-bold wrap-anywhere"><bdi>{selected.name}</bdi></h2>
        <Conversation key={selected.other} lang={lang} other={selected.other} name={selected.name} canSend={selected.canSend} initial={thread} />
      </> : <EmergencyLine lang={lang} />}
      {earlier.length > 0 && <section aria-labelledby="earlier-chats-heading">
        <h2 id="earlier-chats-heading" className="text-section font-bold">{copy.earlierList}</h2>
        <ul>{earlier.map((chat) => <li key={chat.other}>
          <Link href={chatHref(lang, chat.other)} prefetch={false} className={link}><bdi>{chat.name}</bdi></Link>
        </li>)}</ul>
      </section>}
    </div>
  </ShellFrame>;
}
