import Link from 'next/link';
import { Message } from '../../lib/messages';
import { shellCopy } from '../../lib/shell/copy';
import { screenHref, type ShellLanguage } from '../../lib/shell/routes';
import { ShellFrame } from '../shell/frame';
import { buttonVariants } from '../ui/button';

export function IntakeRouteState({ lang, screen, state }: {
  lang: ShellLanguage;
  screen: 'health' | 'draft';
  state: 'loading' | 'unavailable' | 'profile' | 'scan' | 'empty' | 'sign-in';
}) {
  const copy = {
    loading: ['loading', screen, 'retry'],
    unavailable: ['loadError', screen, 'retry'],
    profile: ['profileRequired', 'profile', 'profile'],
    scan: ['scanRequired', 'scan', 'scan'],
    empty: ['noCase', 'scan', 'scan'],
    'sign-in': ['profileRequired', 'profile', 'profile'],
  } as const;
  const [message, destination, action] = copy[state];
  return (
    <ShellFrame lang={lang} screen={screen}>
      <h1 className="mb-4 text-title font-bold">{shellCopy[lang].screens[screen][0]}</h1>
      <div className="space-y-4 rounded-panel border border-line bg-surface p-4">
        <p role={state === 'unavailable' ? 'alert' : 'status'} className="text-body text-muted-ink">
          <Message id={`intake.${message}`} lang={lang} params={{}} />
        </p>
        {state === 'unavailable' && (
          <a className={buttonVariants({ className: 'text-body' })} href={screenHref(destination, lang)}>
            <Message id={`intake.${action}`} lang={lang} params={{}} />
          </a>
        )}
        {state !== 'loading' && state !== 'unavailable' && (
          <Link className={buttonVariants({ className: 'text-body' })} href={screenHref(destination, lang)} prefetch={false}>
            <Message id={`intake.${action}`} lang={lang} params={{}} />
          </Link>
        )}
      </div>
    </ShellFrame>
  );
}
