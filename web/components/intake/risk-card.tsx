import { ArrowUpRight, ShieldCheck, TriangleAlert } from 'lucide-react';
import guidance from '../../generated/shared/clinical/fasting-guidance.json';
import type { RiskSummary } from '../../lib/intake/model';
import { Message } from '../../lib/messages';
import type { ShellLanguage } from '../../lib/shell/routes';

export function RiskCard({ lang, summary }: { lang: ShellLanguage; summary: RiskSummary }) {
  const { category, redFlags } = summary;
  const flagged = redFlags.length > 0;
  const notAdvised = category === 'high' || category === 'incomplete';
  const Icon = flagged || notAdvised ? TriangleAlert : ShieldCheck;
  const tone = flagged ? 'bg-red-surface text-red-ink'
    : notAdvised ? 'bg-amber-surface text-amber-ink' : 'bg-green-surface text-green-ink';

  return (
    <section className="overflow-hidden rounded-panel border border-line bg-surface">
      <h2 className="px-4 pb-3 pt-4 text-section font-semibold"><Message id="intake.riskTitle" lang={lang} params={{}} /></h2>
      <div className={`space-y-1 border-y border-line px-4 py-3 ${tone}`}>
        <p className="flex items-center gap-2 text-body font-semibold">
          <Icon className="shrink-0" size={22} aria-hidden="true" />
          <Message id={`intake.risk.${category}`} lang={lang} params={{}} />
        </p>
        {flagged && (
          <p className="text-body font-semibold"><Message id="intake.redFlag" lang={lang} params={{}} /></p>
        )}
        {notAdvised && (
          <p className="text-body font-semibold"><Message id="plan.fasting-not-advised" lang={lang} params={{}} /></p>
        )}
      </div>
      {category !== 'incomplete' && (
        <div className="space-y-1 px-4 py-3">
          {(!flagged || category === 'high') && (
            <p className="text-body"><Message id={`intake.risk.${category}.advice`} lang={lang} params={{}} /></p>
          )}
          <a className="inline-flex min-h-tap items-center gap-1 text-body font-semibold text-brand underline underline-offset-4"
            href={guidance.citation}>
            <Message id="intake.risk.citation" lang={lang} params={{}} />
            <ArrowUpRight size={18} aria-hidden="true" className="directional-icon shrink-0" />
          </a>
        </div>
      )}
      <p className={`px-4 py-3 text-body text-muted-ink ${category === 'incomplete' ? '' : 'border-t border-line'}`}>
        <Message id={!flagged && guidance.scholarReview.value && category !== 'incomplete'
          ? `intake.religious.${category}` : 'safety.religious.ask-a-scholar'} lang={lang} params={{}} />
      </p>
    </section>
  );
}
