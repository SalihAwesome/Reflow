'use client';

import Link from 'next/link';
import { CircleHelp, CirclePlay } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { screenHref, type ShellLanguage } from '../../lib/shell/routes';
import { tourCopy, type TourId } from './steps';
import { GuidedTour } from './tour';

type HomeTour = Exclude<TourId, 'console'>;
const replayHash = (id: HomeTour) => '#' + id + '-tour';
const sessionCompletions = new Set<TourId>();
export const tourStorageKey = (id: TourId) => 'reflow.tour.' + id;

function completed(id: TourId) {
  try { return localStorage.getItem(tourStorageKey(id)) === 'complete'; }
  catch { return sessionCompletions.has(id); }
}

export function TourLaunch({ id, lang, replay = false, invitation = false }: {
  id: TourId; lang: ShellLanguage; replay?: boolean; invitation?: boolean;
}) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const start = requestAnimationFrame(() => {
      if (id !== 'console' && location.hash === replayHash(id)) {
        history.replaceState(history.state, '', location.pathname + location.search);
        setOpen(true);
      } else if (!invitation && !completed(id)) setOpen(true);
    });
    return () => cancelAnimationFrame(start);
  }, [id, invitation]);
  const close = useCallback(() => {
    try { localStorage.setItem(tourStorageKey(id), 'complete'); }
    catch { sessionCompletions.add(id); }
    setOpen(false);
  }, [id]);
  return <>
    {invitation && <button type="button" aria-haspopup="dialog" onClick={() => setOpen(true)}
      className="press-feedback inline-flex min-h-14 flex-auto items-center justify-center gap-2 rounded-pill border border-line bg-surface px-4 text-body font-semibold text-brand-deep hover:border-brand hover:bg-brand-soft sm:flex-none sm:px-6">
      <CirclePlay size={22} strokeWidth={1.9} aria-hidden="true" />{tourCopy[lang].start}
    </button>}
    {replay && <button type="button" onClick={() => setOpen(true)}
      className="press-feedback flex min-h-tap items-center gap-3 rounded-control px-3 text-start text-ui text-brand-deep hover:bg-brand-soft">
      <CircleHelp size={20} aria-hidden="true" className="shrink-0" />{tourCopy[lang].replay}
    </button>}
    {open && <GuidedTour id={id} lang={lang} onClose={close} />}
  </>;
}

export function HomeTourReplay({ id, lang }: { id: HomeTour; lang: ShellLanguage }) {
  return <Link href={screenHref('home', lang) + replayHash(id)} prefetch={false}
    className="press-feedback inline-flex min-h-tap items-center gap-2 rounded-control text-body font-semibold text-brand-deep underline">
    <CircleHelp size={20} aria-hidden="true" className="shrink-0" />{tourCopy[lang].replay}
  </Link>;
}
