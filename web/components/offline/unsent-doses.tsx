'use client';

import { CloudOff } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { formatDay, formatTime } from '../../lib/daily-use/history-copy';
import { forgetUnsentDose, readUnsentDoses, type UnsentDose } from '../../lib/offline/client';
import { offlineCopy } from '../../lib/offline/copy';
import type { ShellLanguage } from '../../lib/shell/routes';
import { Button } from '../ui/button';

export const dayAndTime = (time: number, lang: ShellLanguage) =>
  formatDay(time, lang, { day: 'numeric', month: 'long' }) + (lang === 'ar' ? '، ' : ', ') + formatTime(time, lang);

export function useUnsentDoses(patientId: string) {
  const router = useRouter();
  const [unsent, setUnsent] = useState<readonly UnsentDose[]>([]);
  const waiting = useRef(false);
  const reload = useCallback(async () => {
    const doses = await readUnsentDoses(patientId);
    waiting.current = doses.some(({ refused }) => !refused);
    setUnsent(doses);
  }, [patientId]);
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    function sent({ data }: MessageEvent) {
      if (data?.kind !== 'doses-sent') return;
      // The page was rendered without these doses.
      if (waiting.current) router.refresh();
      void reload();
    }
    void Promise.resolve().then(reload);
    navigator.serviceWorker.addEventListener('message', sent);
    return () => navigator.serviceWorker.removeEventListener('message', sent);
  }, [reload, router]);
  return { unsent, reload };
}

export function WaitingDose({ lang }: { lang: ShellLanguage }) {
  return <p role="status" className="flex items-start gap-2 text-body">
    <CloudOff size={20} aria-hidden="true" className="mt-1 shrink-0" />{offlineCopy[lang].waiting}
  </p>;
}

export function RefusedDoses({ lang, patientId }: { lang: ShellLanguage; patientId: string }) {
  const { unsent, reload } = useUnsentDoses(patientId);
  const refused = unsent.filter((dose) => dose.refused);
  if (!refused.length) return null;
  const copy = offlineCopy[lang];
  return <section role="alert" className="space-y-3 rounded-panel bg-amber-surface p-4 text-body text-amber-ink">
    <h2 className="font-bold">{copy.refusedTitle}</h2>
    <p>{copy.refusedText}</p>
    <ul className="list-disc space-y-1 ps-6">
      {refused.map((dose) => <li key={dose.id}>
        {copy.refusedDose.replace('{when}', dayAndTime(Date.parse(dose.scheduledAt), lang))}
        {': '}<strong>{dose.status === 'taken' ? copy.taken : copy.notTaken}</strong>
      </li>)}
    </ul>
    <Button variant="inverse" className="text-body"
      onClick={() => { void Promise.all(refused.map(({ id }) => forgetUnsentDose(id))).then(reload); }}>
      {copy.dismiss}
    </Button>
  </section>;
}
