'use client';

import Link from 'next/link';
import { Compass, Waves } from 'lucide-react';
import { shellCopy } from '../../lib/shell/copy';
import { publicHref, screenHref } from '../../lib/shell/routes';
import { siteCopy } from '../../lib/shell/site-copy';
import { buttonVariants } from '../ui/button';
import { useShellLanguage } from './runtime';

// Next.js sends this file with every page, so it stays small and does not load the full page frame.
export function NotFoundScreen() {
  const lang = useShellLanguage();
  const copy = siteCopy[lang].notFound;
  return <main className="shell-gutter mx-auto flex min-h-dvh max-w-patient flex-col items-start justify-center gap-4 py-8">
    <Link href={screenHref('home', lang)} className="inline-flex min-h-tap items-center gap-2 text-section font-bold text-brand-deep">
      <Waves size={30} aria-hidden="true" className="text-brand" />{shellCopy[lang].brand}
    </Link>
    <span className="grid size-14 place-items-center rounded-pill bg-brand-soft text-brand-deep"><Compass size={28} aria-hidden="true" /></span>
    <h1 className="text-title font-bold text-brand-deep">{copy.title}</h1>
    <p className="text-body text-muted-ink">{copy.text}</p>
    <div className="flex flex-wrap items-center gap-3">
      <Link href={screenHref('home', lang)} className={buttonVariants({ className: 'text-body' })}>{shellCopy[lang].backHome}</Link>
      <Link href={publicHref('/help', lang)} className="inline-flex min-h-tap items-center px-2 text-body font-semibold text-brand underline underline-offset-4">
        {siteCopy[lang].helpLink}
      </Link>
    </div>
  </main>;
}
