'use client';

'use client';

import { useEffect, useState } from 'react';
import { chatUnread } from '../../lib/chat/actions';
import { chatCopy } from '../../lib/chat/copy';
import { useWhileVisible } from '../../lib/chat/visible';
import type { ShellLanguage } from '../../lib/shell/routes';

const numberFor = (value: number, lang: ShellLanguage) =>
  new Intl.NumberFormat(lang === 'ar' ? 'ar-QA-u-nu-arab' : 'en-QA').format(value);

export function UnreadBadge({ count, lang }: { count: number; lang: ShellLanguage }) {
  return <span className="rounded-pill bg-amber-surface px-2 py-0.5 text-caption font-semibold text-amber-ink">
    {chatCopy[lang].unread({ count: numberFor(count, lang) })}
  </span>;
}

// The console menu is on every console page, so it asks for the count itself.
export function ChatCount({ lang }: { lang: ShellLanguage }) {
  const [count, setCount] = useState(0);
  const refresh = () => { void chatUnread().then((total) => { if (total !== null) setCount(total); }).catch(() => undefined); };
  useEffect(refresh, []);
  useWhileVisible(refresh);
  return count > 0 && <UnreadBadge count={count} lang={lang} />;
}
