import type { ReactNode } from 'react';
import type { ShellLanguage } from '../../lib/shell/routes';
import { StatusTag } from './status-tag';

export function PageHeader({ lang, title, intro, fake = false, tour }: {
  lang: ShellLanguage; title: ReactNode; intro?: ReactNode; fake?: boolean; tour?: string;
}) {
  return <header className="space-y-2">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h1 data-tour={tour} className="text-title font-bold text-brand-deep">{title}</h1>
      {fake && <StatusTag lang={lang} kind="fake" />}
    </div>
    {intro && <div className="text-body text-muted-ink">{intro}</div>}
  </header>;
}
