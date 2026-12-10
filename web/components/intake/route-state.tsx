import Link from 'next/link';
import { Clock, RefreshCw, ScanLine, UserRound } from 'lucide-react';
import { Message } from '../../lib/messages';
import { shellCopy } from '../../lib/shell/copy';
import { screenHref, type ShellLanguage } from '../../lib/shell/routes';
import { ShellFrame } from '../shell/frame';
import { Notice } from '../shell/notice';
import { PageHeader } from '../shell/page-header';
import { buttonVariants } from '../ui/button';

const icons = {
  loading: Clock, unavailable: RefreshCw, profile: UserRound, scan: ScanLine, empty: ScanLine, 'sign-in': UserRound,
};
const actionClass = buttonVariants({ className: 'text-body' });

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
  const label = <Message id={`intake.${action}`} lang={lang} params={{}} />;
  return (
    <ShellFrame lang={lang} screen={screen}>
      <div className="space-y-5">
        <PageHeader lang={lang} title={shellCopy[lang].screens[screen]} />
        <Notice Icon={icons[state]} alert={state === 'unavailable'} action={state === 'unavailable'
          ? <a className={actionClass} href={screenHref(destination, lang)}>{label}</a>
          : state !== 'loading' && <Link className={actionClass} href={screenHref(destination, lang)} prefetch={false}>{label}</Link>}>
          <Message id={`intake.${message}`} lang={lang} params={{}} />
        </Notice>
      </div>
    </ShellFrame>
  );
}
