import Link from 'next/link';
import { ArrowRight, BookOpen, ChevronDown, LifeBuoy, Phone } from 'lucide-react';
import { breakFast, religiousTopics } from '../../lib/daily-use/safety';
import { Message } from '../../lib/messages';
import { shellCopy } from '../../lib/shell/copy';
import { breakFastHref, type ShellLanguage } from '../../lib/shell/routes';
import { buttonVariants } from '../ui/button';

export function FastingHelpRow({ lang }: { lang: ShellLanguage }) {
  const copy = shellCopy[lang];
  return <Link href={breakFastHref(lang)} prefetch={false}
    className="press-feedback flex min-h-tap items-center gap-3 rounded-panel border border-line bg-surface px-4 py-3 hover:bg-brand-soft active:bg-brand-soft">
    <LifeBuoy size={24} aria-hidden="true" className="shrink-0 text-brand" />
    <span className="min-w-0 flex-1 text-body">
      <span className="block font-semibold">{copy.unwell}</span>
      <span className="block text-muted-ink">{copy.unwellHelp}</span>
    </span>
    <ArrowRight size={20} aria-hidden="true" className="directional-icon shrink-0 text-brand" />
  </Link>;
}

export function BreakFastGuide({ lang, inline = false }: { lang: ShellLanguage; inline?: boolean }) {
  const Heading = inline ? 'h2' : 'h1';
  return <section aria-labelledby="break-fast-heading" className="space-y-4">
    <header className="space-y-2">
      <Heading id="break-fast-heading" className="text-title font-bold text-red-ink">
        <Message id="safety.break-fast.title" lang={lang} params={{}} />
      </Heading>
      <p className="text-body"><Message id="safety.break-fast.intro" lang={lang} params={{}} /></p>
    </header>
    <ul className="divide-y divide-line rounded-panel border border-line bg-surface px-4 text-body">
      {(['low', 'high'] as const).map((side) => <li key={side} className="py-3">
        <Message id={'safety.break-fast.' + side} lang={lang} params={breakFast.limits[side]} />
      </li>)}
      <li className="py-3"><Message id="safety.break-fast.symptoms" lang={lang} params={{}} /></li>
    </ul>
    <div className="space-y-2">
      <p className="text-body font-semibold"><Message id="safety.break-fast.emergency" lang={lang} params={{}} /></p>
      <a href={'tel:' + breakFast.emergency.number} className={buttonVariants({
        className: 'w-full gap-3 bg-red-ink text-body hover:bg-red-ink active:bg-red-ink',
      })}>
        <Phone size={20} aria-hidden="true" />
        <Message id="daily-use.call-emergency" lang={lang} params={{ number: breakFast.emergency.number }} />
      </a>
    </div>
    {breakFast.reviewer === null && <p className="text-ui text-muted-ink">
      <Message id="daily-use.draft-rule" lang={lang} params={{}} />
    </p>}
  </section>;
}

export function ReligiousGuidance({ lang, open = false }: { lang: ShellLanguage; open?: boolean }) {
  return <details open={open} className="group rounded-panel border border-line bg-surface">
    <summary className="flex min-h-14 cursor-pointer list-none items-center gap-2 rounded-panel px-4 py-2 text-brand-deep">
      <BookOpen size={21} aria-hidden="true" className="shrink-0" />
      <h2 className="flex-1 text-body font-semibold"><Message id="daily-use.guidance" lang={lang} params={{}} /></h2>
      <ChevronDown size={20} aria-hidden="true" className="shrink-0 group-open:rotate-180" />
    </summary>
    <dl className="divide-y divide-line border-t border-line px-4 text-body">
      {Object.entries(religiousTopics).map(([topic, guidance]) => <div key={topic} className="py-3">
        <dt className="font-semibold"><Message id={'daily-use.topic.' + topic} lang={lang} params={{}} /></dt>
        <dd className="text-muted-ink">
          {guidance ? <>
            <p>{guidance.text[lang]}</p>
            <a className="inline-flex min-h-tap items-center underline underline-offset-4" href={guidance.citation}>
              <Message id="daily-use.guidance-source" lang={lang} params={{}} />
            </a>
          </> : <Message id="safety.religious.ask-a-scholar" lang={lang} params={{}} />}
        </dd>
      </div>)}
    </dl>
  </details>;
}
