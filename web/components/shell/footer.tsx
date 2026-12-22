import Link from 'next/link';
import { publicHref, type ShellLanguage } from '../../lib/shell/routes';
import { siteCopy } from '../../lib/shell/site-copy';
import { cn } from '../../lib/utils';

export function SiteFooter({ lang, width }: { lang: ShellLanguage; width: string }) {
  const copy = siteCopy[lang];
  return <footer className="patient-nav border-t border-line bg-surface print:hidden">
    <div className={cn('shell-gutter mx-auto flex flex-wrap items-center justify-between gap-x-6 gap-y-1 py-3', width)}>
      <nav aria-label={copy.footer}>
        <ul className="-mx-2 flex flex-wrap">
          {([['/help', copy.helpLink], ['/privacy', copy.privacy.title], ['/about', copy.about.title]] as const).map(([path, title]) => <li key={path}>
            <Link href={publicHref(path, lang)} prefetch={false}
              className="inline-flex min-h-tap items-center rounded-control px-2 text-ui font-semibold text-brand-deep hover:underline">
              {title}
            </Link>
          </li>)}
        </ul>
      </nav>
      <p className="text-ui text-muted-ink">{copy.footerNote}</p>
    </div>
  </footer>;
}
