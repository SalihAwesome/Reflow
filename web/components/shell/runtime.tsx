'use client';

import { createContext, useContext, useEffect, type ReactNode } from 'react';
import { Toaster } from 'sonner';
import { direction, type ShellLanguage } from '../../lib/shell/routes';
import { ClockRuntime } from './clock-runtime';

const ShellLocale = createContext<ShellLanguage>('en');

export function useShellLanguage() {
  return useContext(ShellLocale);
}

export function ShellRuntime({ lang, children }: { lang: ShellLanguage; children: ReactNode }) {
  useEffect(() => {
    if ('serviceWorker' in navigator) {
      void navigator.serviceWorker.register('/sw.js').catch((error: unknown) => {
        console.warn('Reflow service worker could not register', error);
      });
    }
  }, []);

  return (
    <ShellLocale.Provider value={lang}>
      <ClockRuntime />
      {children}
      <Toaster
        theme="light"
        dir={direction(lang)}
        position="top-center"
        toastOptions={{
          style: {
            background: 'var(--color-board)',
            color: 'var(--color-board-ink)',
            borderColor: 'var(--color-board-line)',
            borderRadius: 'var(--radius-panel)',
            boxShadow: 'var(--shadow-panel)',
            fontFamily: 'var(--font-reflow), sans-serif',
            fontSize: 'var(--text-ui)',
          },
        }}
      />
    </ShellLocale.Provider>
  );
}
