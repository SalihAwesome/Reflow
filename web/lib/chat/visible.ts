'use client';

import { useEffect, useEffectEvent } from 'react';

export const chatPollMs = 10_000;

// Runs the work every ten seconds while the page is visible, and at once when it becomes visible again.
export function useWhileVisible(work: () => void) {
  const run = useEffectEvent(() => { if (document.visibilityState === 'visible') work(); });
  useEffect(() => {
    const timer = setInterval(run, chatPollMs);
    const shown = () => run();
    document.addEventListener('visibilitychange', shown);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', shown);
    };
  }, []);
}
