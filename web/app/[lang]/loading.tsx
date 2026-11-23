'use client';

import { Clock3 } from 'lucide-react';
import { useShellLanguage } from '../../components/shell/runtime';
import { shellCopy } from '../../lib/shell/copy';

export default function Loading() {
  const lang = useShellLanguage();
  return (
    <main className="shell-gutter mx-auto max-w-patient py-8">
      <p role="status" className="flex items-center gap-3 text-body text-muted-ink">
        <Clock3 size={22} aria-hidden="true" />
        {shellCopy[lang].loading}
      </p>
    </main>
  );
}
