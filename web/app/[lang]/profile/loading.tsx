'use client';

import { useParams } from 'next/navigation';
import { ShellFrame } from '../../../components/shell/frame';
import { onboardingCopy } from '../../../lib/onboarding/copy';
import { shellCopy } from '../../../lib/shell/copy';

export default function LoadingProfile() {
  const lang = useParams().lang === 'ar' ? 'ar' : 'en';
  return (
    <ShellFrame lang={lang} screen="profile">
      <h1 className="text-title font-bold">{shellCopy[lang].screens.profile[0]}</h1>
      <p role="status" className="mt-4 rounded-panel border border-line bg-surface p-4 text-body text-muted-ink">
        {onboardingCopy[lang].loading}
      </p>
    </ShellFrame>
  );
}
