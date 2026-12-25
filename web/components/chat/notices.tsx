import Link from 'next/link';
import { CircleAlert, TriangleAlert } from 'lucide-react';
import { chatCopy } from '../../lib/chat/copy';
import { breakFastHref, type ShellLanguage } from '../../lib/shell/routes';
import { buttonVariants } from '../ui/button';

export function ChatDemoNotice({ lang }: { lang: ShellLanguage }) {
  return <p className="flex items-start gap-2 rounded-control bg-fake-surface p-3 text-body text-fake-ink">
    <CircleAlert size={20} className="mt-1 shrink-0" aria-hidden="true" />{chatCopy[lang].demo}
  </p>;
}

export function EmergencyLine({ lang }: { lang: ShellLanguage }) {
  return <p className="flex items-start gap-2 rounded-control bg-amber-surface p-3 text-body text-amber-ink">
    <TriangleAlert size={20} className="mt-1 shrink-0" aria-hidden="true" />
    <span>
      {chatCopy[lang].emergency}{' '}
      <Link href={breakFastHref(lang)} prefetch={false} className="font-semibold underline underline-offset-4">{chatCopy[lang].fastingHelp}</Link>
    </span>
  </p>;
}

export function ChatLoadError({ href, lang }: { href: string; lang: ShellLanguage }) {
  return <section className="space-y-3 rounded-panel border border-line bg-surface p-4 text-body">
    <p role="alert">{chatCopy[lang].loadError}</p>
    <Link href={href} prefetch={false} className={buttonVariants()}>{chatCopy[lang].reload}</Link>
  </section>;
}
