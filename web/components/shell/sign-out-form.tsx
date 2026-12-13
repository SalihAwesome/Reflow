'use client';

import { LogOut } from 'lucide-react';
import { invitationStorageKey } from '../../lib/caregiver/storage';
import { sendToNotificationWorker, workerRegistration } from '../../lib/notifications/browser';
import { shellCopy } from '../../lib/shell/copy';
import type { ShellLanguage } from '../../lib/shell/routes';
import { signOut } from '../../lib/supabase/actions';
import { Button } from '../ui/button';

function clearSessionData() {
  try { sessionStorage.removeItem(invitationStorageKey); } catch { /* Storage can be disabled. */ }
  if ('serviceWorker' in navigator) {
    void workerRegistration().then(({ active }) => {
      if (active) return sendToNotificationWorker(active, { kind: 'bind-notifications', patientId: null });
    }).catch(() => undefined);
  }
}

export function SignOutForm({ lang, sidebar = false }: { lang: ShellLanguage; sidebar?: boolean }) {
  return <form action={signOut.bind(null, lang)} onSubmit={clearSessionData} className={sidebar ? undefined : 'mt-4'}>
    <Button type="submit" variant="inverse" className={sidebar
      ? 'w-full justify-start gap-3 bg-transparent px-3 text-start font-normal'
      : 'border border-line bg-surface text-body'}>
      <LogOut size={20} aria-hidden="true" className="shrink-0" />
      {shellCopy[lang].signOut}
    </Button>
  </form>;
}
