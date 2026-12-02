'use client';

import Link from 'next/link';
import { CircleHelp } from 'lucide-react';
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

export function TourLaunch({ id, lang, replay = false }: { id: TourId; lang: ShellLanguage; replay?: boolean }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const start = requestAnimationFrame(() => {
      if (id !== 'console' && location.hash === replayHash(id)) {
        history.replaceState(history.state, '', location.pathname + location.search);
        setOpen(true);
      } else if (!completed(id)) setOpen(true);
    });
    return () => cancelAnimationFrame(start);
  }, [id]);
  const close = useCallback(() => {
    try { localStorage.setItem(tourStorageKey(id), 'complete'); }
    catch { sessionCompletions.add(id); }
    setOpen(false);
  }, [id]);
  return <>
    {replay && <button type="button" onClick={() => setOpen(true)}
      className="press-feedback flex min-h-tap w-full items-center gap-3 rounded-control px-3 text-start text-ui text-board-muted hover:bg-board-raised hover:text-board-ink active:bg-board-raised">
      <CircleHelp size={20} aria-hidden="true" className="shrink-0" />{tourCopy[lang].replay}
    </button>}
    {open && <GuidedTour id={id} lang={lang} onClose={close} />}
  </>;
}

export function HomeTourReplay({ id, lang }: { id: HomeTour; lang: ShellLanguage }) {
  return <Link href={screenHref('home', lang) + replayHash(id)} prefetch={false}
    className="press-feedback flex min-h-tap items-center gap-3 px-4 py-3 text-body font-semibold text-ink hover:bg-brand-soft active:bg-brand-soft">
    <CircleHelp size={20} strokeWidth={1.75} aria-hidden="true" className="shrink-0 text-muted-ink" />{tourCopy[lang].replay}
  </Link>;
}
