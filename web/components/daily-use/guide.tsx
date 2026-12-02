import Link from 'next/link';
import { Activity, ArrowDown, ArrowRight, ArrowUp, BookOpen, ExternalLink, Phone, TriangleAlert } from 'lucide-react';
import { breakFast, religiousTopics } from '../../lib/daily-use/safety';
import { Message } from '../../lib/messages';
import { breakFastHref, type ShellLanguage } from '../../lib/shell/routes';
import { cn } from '../../lib/utils';
import { buttonVariants } from '../ui/button';

export function SafetyLink({ lang }: { lang: ShellLanguage }) {
  return <Link href={breakFastHref(lang)} className={buttonVariants({
    className: 'w-full justify-start gap-3 border border-red-ink/25 bg-red-surface px-4 text-body text-red-ink shadow-none hover:border-red-ink/60 hover:bg-red-surface active:bg-red-surface',
  })}>
    <TriangleAlert size={22} aria-hidden="true" className="shrink-0" />
    <span className="grow"><Message id="safety.break-fast.title" lang={lang} params={{}} /></span>
    <ArrowRight size={20} aria-hidden="true" className="directional-icon shrink-0" />
  </Link>;
}

const limitIcons = { low: ArrowDown, high: ArrowUp, symptoms: Activity } as const;

export function BreakFastGuide({ lang, inline = false }: { lang: ShellLanguage; inline?: boolean }) {
  const Heading = inline ? 'h2' : 'h1';
  return <section aria-labelledby="break-fast-heading" className={inline ? 'space-y-4' : 'space-y-6'}>
    <header className="space-y-2">
      <Heading id="break-fast-heading" className="flex items-center gap-3 text-title font-semibold text-red-ink">
        <TriangleAlert size={inline ? 28 : 34} aria-hidden="true" className="shrink-0" />
        <Message id="safety.break-fast.title" lang={lang} params={{}} />
      </Heading>
      <p className="text-body font-semibold"><Message id="safety.break-fast.intro" lang={lang} params={{}} /></p>
    </header>
    <ul className={inline ? 'divide-y divide-red-ink/20 border-y border-red-ink/20'
      : 'divide-y divide-line overflow-hidden rounded-panel border border-red-ink/30 bg-surface shadow-lift'}>
      {(['low', 'high', 'symptoms'] as const).map((limit) => {
        const Icon = limitIcons[limit];
        return <li key={limit} className={'flex items-start gap-3 py-3 text-body ' + (inline ? '' : 'px-4')}>
          <span className="grid size-8 shrink-0 place-items-center rounded-control bg-red-surface text-red-ink">
            <Icon size={20} aria-hidden="true" />
          </span>
          <p className="min-w-0 pt-px">{limit === 'symptoms'
            ? <Message id="safety.break-fast.symptoms" lang={lang} params={{}} />
            : <Message id={'safety.break-fast.' + limit} lang={lang} params={breakFast.limits[limit]} />}</p>
        </li>;
      })}
    </ul>
    <div className="space-y-2">
      <p className="text-ui font-semibold text-red-ink"><Message id="safety.break-fast.emergency" lang={lang} params={{}} /></p>
      <a href={'tel:' + breakFast.emergency.number} className={cn(buttonVariants({ variant: 'danger' }), 'board-figures w-full gap-3 py-3 text-section')}>
        <Phone size={22} aria-hidden="true" />
        <Message id="daily-use.call-emergency" lang={lang} params={{ number: breakFast.emergency.number }} />
      </a>
    </div>
    {breakFast.reviewer === null && <p className="text-ui text-muted-ink">
      <Message id="daily-use.draft-rule" lang={lang} params={{}} />
    </p>}
  </section>;
}

export function ReligiousGuidance({ lang }: { lang: ShellLanguage }) {
  return <section className="space-y-3" aria-labelledby="religious-guidance-heading">
    <h2 id="religious-guidance-heading" className="flex items-center gap-2 text-section font-semibold">
      <BookOpen size={22} aria-hidden="true" className="text-muted-ink" />
      <Message id="daily-use.guidance" lang={lang} params={{}} />
    </h2>
    <dl className="divide-y divide-line overflow-hidden rounded-panel border border-line bg-surface">
      {Object.entries(religiousTopics).map(([topic, guidance]) => <div key={topic} className="space-y-1 px-4 py-3">
        <dt className="text-body font-semibold"><Message id={'daily-use.topic.' + topic} lang={lang} params={{}} /></dt>
        <dd className="text-body text-muted-ink">
          {guidance ? <>
            <p>{guidance.text[lang]}</p>
            <a className="inline-flex min-h-tap items-center gap-2 font-semibold text-brand underline" href={guidance.citation}>
              <Message id="daily-use.guidance-source" lang={lang} params={{}} />
              <ExternalLink size={18} aria-hidden="true" className="shrink-0" />
            </a>
          </> : <Message id="safety.religious.ask-a-scholar" lang={lang} params={{}} />}
        </dd>
      </div>)}
    </dl>
  </section>;
}
