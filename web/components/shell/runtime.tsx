'use client';

import { createContext, useContext, useEffect, type ReactNode } from 'react';
import { Toaster } from 'sonner';
import { sendUnsentDoses } from '../../lib/offline/client';
import { direction, type ShellLanguage } from '../../lib/shell/routes';
import { ClockRuntime } from './clock-runtime';

const ShellLocale = createContext<ShellLanguage>('en');

export function useShellLanguage() {
  return useContext(ShellLocale);
}

export function ShellRuntime({ lang, children }: { lang: ShellLanguage; children: ReactNode }) {
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    void navigator.serviceWorker.register('/sw.js').catch((error: unknown) => {
      console.warn('Reflow service worker could not register', error);
    });
    // Not every browser lets the worker send in the background, so an open page asks for it too.
    function send() {
      if (document.visibilityState === 'visible') void sendUnsentDoses().catch(() => undefined);
    }
    send();
    window.addEventListener('online', send);
    document.addEventListener('visibilitychange', send);
    return () => {
      window.removeEventListener('online', send);
      document.removeEventListener('visibilitychange', send);
    };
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
            background: 'var(--color-surface)',
            color: 'var(--color-ink)',
            borderColor: 'var(--color-line)',
            borderRadius: 'var(--radius-control)',
            boxShadow: 'var(--shadow-panel)',
          },
        }}
      />
    </ShellLocale.Provider>
  );
}
