import { appClock } from './index';

const storageKey = 'reflow.clock-correction';

export function saveClockCorrection() {
  try { localStorage.setItem(storageKey, String(appClock.correction())); } catch { /* Storage can be disabled. */ }
}

export function restoreClockCorrection() {
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved !== null && Number.isFinite(Number(saved))) appClock.restore(Number(saved));
  } catch { /* Storage can be disabled. */ }
}
