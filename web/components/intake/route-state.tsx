import Link from 'next/link';
import { ArrowRight, ClipboardList, HeartPulse } from 'lucide-react';
import { Message } from '../../lib/messages';
import { shellCopy } from '../../lib/shell/copy';
import { screenHref, type ShellLanguage } from '../../lib/shell/routes';
import { ShellFrame } from '../shell/frame';
import { buttonVariants } from '../ui/button';

const block = 'rounded-control bg-line/60';

function HealthSkeleton() {
  return <div aria-hidden="true">
    <div className={'h-5 w-4/5 ' + block} />
    <div className="mt-6 space-y-2">
      <div className={'h-4 w-28 ' + block} />
      <div className="h-1.5 rounded-pill bg-line/60" />
    </div>
    <div className={'mt-6 h-7 w-3/4 ' + block} />
    <div className="mt-4 space-y-2">
      {[0, 1, 2].map((row) => <div key={row} className="flex min-h-14 items-center gap-3 rounded-control border border-line bg-paper px-4">
        <div className="size-5 rounded-pill bg-line/60" />
        <div className={'h-5 w-2/5 ' + block} />
      </div>)}
    </div>
    <div className={'mt-6 h-tap ' + block} />
  </div>;
}

function DraftSkeleton() {
  return <div aria-hidden="true">
    <div className={'h-5 w-4/5 ' + block} />
    <div className={'mt-8 h-7 w-32 ' + block} />
    <div className="mt-3 divide-y divide-line overflow-hidden rounded-panel border border-line bg-surface">
      {[0, 1, 2].map((row) => <div key={row} className="flex items-center gap-3 px-4 py-3">
        <div className={'size-12 ' + block} />
        <div className={'h-5 w-2/5 ' + block} />
      </div>)}
    </div>
    <div className="mt-5 space-y-3 rounded-panel border border-line bg-surface p-4">
      <div className={'h-7 w-40 ' + block} />
      <div className={'h-12 ' + block} />
      <div className={'h-5 w-3/5 ' + block} />
    </div>
  </div>;
}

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
  const Icon = screen === 'health' ? HeartPulse : ClipboardList;
  const actionClass = buttonVariants({ className: 'w-full justify-between text-body' });
  return (
    <ShellFrame lang={lang} screen={screen}>
      <h1 className="text-title font-semibold">{shellCopy[lang].screens[screen][0]}</h1>
      {state === 'loading' ? <div role="status" className="mt-3">
        <span className="sr-only"><Message id={`intake.${message}`} lang={lang} params={{}} /></span>
        {screen === 'health' ? <HealthSkeleton /> : <DraftSkeleton />}
      </div> : <div className="mt-5 space-y-4 rounded-panel border border-line bg-surface p-4 sm:p-5">
        <p role={state === 'unavailable' ? 'alert' : 'status'} className="flex items-start gap-3 text-body text-muted-ink">
          <Icon size={22} strokeWidth={1.75} aria-hidden="true" className="mt-1 shrink-0" />
          <Message id={`intake.${message}`} lang={lang} params={{}} />
        </p>
        {state === 'unavailable' ? (
          <a className={buttonVariants({ className: 'w-full text-body' })} href={screenHref(destination, lang)}>
            <Message id={`intake.${action}`} lang={lang} params={{}} />
          </a>
        ) : (
          <Link className={actionClass} href={screenHref(destination, lang)} prefetch={false}>
            <Message id={`intake.${action}`} lang={lang} params={{}} />
            <ArrowRight size={20} aria-hidden="true" className="directional-icon shrink-0" />
          </Link>
        )}
      </div>}
    </ShellFrame>
  );
}
