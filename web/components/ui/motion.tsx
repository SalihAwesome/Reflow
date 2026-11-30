'use client';

import { motion } from 'motion/react';
import { useLayoutEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { ShellLanguage } from '../../lib/shell/routes';

const preference = '(prefers-reduced-motion: reduce)';
const query = () => typeof window !== 'undefined' ? window.matchMedia?.(preference) : undefined;
const snapshot = () => query()?.matches ?? false;
const serverSnapshot = () => false;
function subscribe(onChange: () => void) {
  const media = query();
  media?.addEventListener?.('change', onChange);
  return () => media?.removeEventListener?.('change', onChange);
}

export function useReducedMotion() {
  return useSyncExternalStore(subscribe, snapshot, serverSnapshot);
}

export const easeOut = [0.22, 1, 0.36, 1] as const;

let previousEntry: number | undefined;
const historyIndex = () => typeof window !== 'undefined' ? window.navigation?.currentEntry?.index : undefined;

export function RouteMotion({ children, lang }: { children: ReactNode; lang: ShellLanguage }) {
  const [backwards] = useState(() => {
    const currentEntry = historyIndex();
    return currentEntry !== undefined && previousEntry !== undefined && currentEntry < previousEntry;
  });
  useLayoutEffect(() => { previousEntry = historyIndex(); }, []);
  return <SlideIn lang={lang} backwards={backwards} route>{children}</SlideIn>;
}

export function SlideIn({ children, lang, backwards = false, route = false, appear = true }: {
  children: ReactNode; lang: ShellLanguage; backwards?: boolean; route?: boolean; appear?: boolean;
}) {
  const reduced = useReducedMotion();
  const direction = (lang === 'ar' ? -1 : 1) * (backwards ? -1 : 1);
  return <motion.div
    className={route ? 'motion-transform route-motion' : 'motion-transform'}
    initial={appear ? { opacity: 0.7, x: reduced ? 0 : direction * (route ? 12 : 20) } : false}
    animate={{ opacity: 1, x: 0 }}
    transition={{ duration: reduced ? 0.15 : 0.24, ease: easeOut }}>
    {children}
  </motion.div>;
}

export function StaggeredItem({ children, index, className }: {
  children: ReactNode; index: number; className?: string;
}) {
  const reduced = useReducedMotion();
  return <motion.li className={className ? 'motion-transform ' + className : 'motion-transform'}
    initial={{ opacity: 0.7, y: reduced ? 0 : 5 }} animate={{ opacity: 1, y: 0 }}
    transition={{ duration: 0.15, delay: reduced ? 0 : Math.min(index, 5) * 0.025, ease: easeOut }}>
    {children}
  </motion.li>;
}

export function CheckPop({ children }: { children: ReactNode }) {
  const reduced = useReducedMotion();
  return <motion.span className="motion-transform inline-flex"
    initial={{ opacity: 0.6, scale: reduced ? 1 : 0.72 }}
    animate={{ opacity: 1, scale: reduced ? 1 : [0.72, 1.12, 1] }}
    transition={{ duration: reduced ? 0.15 : 0.24, ease: easeOut }}>
    {children}
  </motion.span>;
}
