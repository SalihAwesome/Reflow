'use client';

import { useEffect } from 'react';
import { sessionStartedEvent } from '../../lib/monitoring/browser';

export function SessionStarted() {
  useEffect(() => { window.dispatchEvent(new Event(sessionStartedEvent)); }, []);
  return null;
}
