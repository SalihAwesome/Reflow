'use client';

import { useSyncExternalStore } from 'react';
import { monitorMarkup } from '../../lib/monitoring/copy';
import type { ShellLanguage } from '../../lib/shell/routes';

// Safari on an iPhone or iPad has web push only in a site that was opened from the Home Screen.
function needsHomeScreen() {
  const { userAgent, maxTouchPoints } = navigator;
  // An iPad calls itself a Mac, but a Mac has no touch screen.
  const apple = /iPhone|iPad|iPod/.test(userAgent) || (userAgent.includes('Macintosh') && maxTouchPoints > 1);
  return apple && !('PushManager' in window) && !('standalone' in navigator && navigator.standalone);
}

const never = () => () => {};

// The server cannot know the phone, so the first render never shows the steps.
export const useNeedsHomeScreen = () => useSyncExternalStore(never, needsHomeScreen, () => false);

export function HomeScreenSteps({ lang }: { lang: ShellLanguage }) {
  const copy = monitorMarkup[lang];
  return <div className="space-y-2 text-body text-muted-ink">
    <p className="font-semibold text-ink">{copy.homeScreen}</p>
    <ol className="list-decimal space-y-1 ps-6">
      {copy.homeScreenSteps.map((step) => <li key={step}>{step}</li>)}
    </ol>
  </div>;
}
