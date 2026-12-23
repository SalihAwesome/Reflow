'use client';

import { LogOut } from 'lucide-react';
import { useEffect } from 'react';
import { accountCopy } from '../../lib/accounts/copy';
import { invitationStorageKey } from '../../lib/caregiver/storage';
import { sendToNotificationWorker, workerRegistration } from '../../lib/notifications/browser';
import { forgetSavedPlan, forgetUnsentDoses } from '../../lib/offline/client';
import { shellCopy } from '../../lib/shell/copy';
import type { ShellLanguage } from '../../lib/shell/routes';
import { signOut, switchCaregiverAccount } from '../../lib/supabase/actions';
import { Button } from '../ui/button';

function unbindPhone() {
  void forgetSavedPlan().catch(() => undefined);
  if ('serviceWorker' in navigator) {
    void workerRegistration().then(({ active }) => {
      if (active) return sendToNotificationWorker(active, { kind: 'bind-notifications', patientId: null });
    }).catch(() => undefined);
  }
}

function clearSessionData() {
  try { sessionStorage.removeItem(invitationStorageKey); } catch { /* Storage can be disabled. */ }
  unbindPhone();
}

// Deleting an account can fail, so the page that confirms it clears the browser and not the form that asks for it.
export function AccountDeleted() {
  useEffect(() => {
    clearSessionData();
    void forgetUnsentDoses().catch(() => undefined);
  }, []);
  return null;
}

export function SwitchAccountForm({ lang }: { lang: ShellLanguage }) {
  return <form action={switchCaregiverAccount.bind(null, lang)} onSubmit={unbindPhone}>
    <Button type="submit" variant="inverse" className="border border-line bg-surface text-body">
      <LogOut size={20} aria-hidden="true" className="shrink-0" />
      {accountCopy[lang].switchAccount}
    </Button>
  </form>;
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
