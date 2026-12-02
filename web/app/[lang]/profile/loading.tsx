'use client';

import { useParams } from 'next/navigation';
import { ShellFrame } from '../../../components/shell/frame';
import { onboardingCopy } from '../../../lib/onboarding/copy';
import { shellCopy } from '../../../lib/shell/copy';

const block = 'rounded-control bg-line/60';

export default function LoadingProfile() {
  const lang = useParams().lang === 'ar' ? 'ar' : 'en';
  return (
    <ShellFrame lang={lang} screen="profile">
      <h1 className="text-title font-semibold">{shellCopy[lang].screens.profile[0]}</h1>
      <div role="status" className="mt-3">
        <span className="sr-only">{onboardingCopy[lang].loading}</span>
        <div aria-hidden="true">
          <div className="flex items-center gap-1.5">
            <div className={'size-8 ' + block} />
            <div className="h-0.5 w-5 bg-line/60" />
            <div className={'size-8 ' + block} />
            <div className={'ms-1.5 h-4 w-20 ' + block} />
          </div>
          <div className={'mt-5 h-5 w-4/5 ' + block} />
          <div className="mt-4 space-y-5 rounded-panel border border-line bg-surface p-4 sm:p-5">
            <div className="grid grid-cols-2 gap-3">
              {[0, 1].map((field) => <div key={field} className="space-y-1.5">
                <div className={'h-4 w-16 ' + block} />
                <div className={'h-tap ' + block} />
              </div>)}
            </div>
            <div className={'h-tap ' + block} />
            <div className="space-y-1.5">
              <div className={'h-4 w-24 ' + block} />
              <div className={'h-tap ' + block} />
            </div>
          </div>
          <div className={'mt-4 h-tap ' + block} />
        </div>
      </div>
    </ShellFrame>
  );
}
