'use client';

import { Printer } from 'lucide-react';
import { useEffect } from 'react';
import { historyCopy } from '../../lib/daily-use/history-copy';
import type { ShellLanguage } from '../../lib/shell/routes';
import { Button } from '../ui/button';

export function PrintReport({ lang }: { lang: ShellLanguage }) {
  // A closed day prints as its heading only, so every day opens for the printer and closes again after it.
  useEffect(() => {
    let opened: HTMLDetailsElement[] = [];
    const open = () => {
      opened = [...document.querySelectorAll<HTMLDetailsElement>('main details:not([open])')];
      for (const item of opened) item.open = true;
    };
    const close = () => { for (const item of opened) item.open = false; };
    window.addEventListener('beforeprint', open);
    window.addEventListener('afterprint', close);
    return () => {
      window.removeEventListener('beforeprint', open);
      window.removeEventListener('afterprint', close);
    };
  }, []);
  return <Button variant="inverse" onClick={() => window.print()} className="border border-line text-body print:hidden">
    <Printer size={20} aria-hidden="true" className="shrink-0" />{historyCopy[lang].print}
  </Button>;
}
