'use client';

import type { MouseEvent } from 'react';
import { accountCopy } from '../../lib/accounts/copy';
import type { DestinationId } from '../../lib/accounts/roles';
import { forgetSavedPlan } from '../../lib/offline/client';
import type { ShellLanguage } from '../../lib/shell/routes';

// The link leaves the page at once, so it waits until the saved plan of the last person is gone, but not for long.
function leave(event: MouseEvent<HTMLAnchorElement>) {
  if (event.metaKey || event.ctrlKey || event.shiftKey) return;
  event.preventDefault();
  const { href } = event.currentTarget;
  void Promise.race([forgetSavedPlan(), new Promise((resolve) => setTimeout(resolve, 1_000))]).then(() => window.location.assign(href));
}

// The colours, the logo and the wording follow Google's branding rules for this button.
export function GoogleButton({ lang, next }: { lang: ShellLanguage; next?: DestinationId }) {
  const query = new URLSearchParams(next ? { lang, next } : { lang });
  // A plain link: a prefetch would start the sign-in.
  return <a href={'/api/auth/google/start?' + query} onClick={leave}
    className="flex min-h-tap w-full items-center justify-center gap-2.5 rounded-pill border bg-paper px-3 py-2 text-body font-medium"
    style={{ borderColor: '#747775', color: '#1f1f1f', fontFamily: 'Roboto, var(--font-reflow), sans-serif' }}>
    <svg viewBox="0 0 48 48" aria-hidden="true" className="size-5 shrink-0">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
    {accountCopy[lang].continueGoogle}
  </a>;
}
