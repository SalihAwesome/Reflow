import { ShieldCheck, TriangleAlert } from 'lucide-react';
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
    : notAdvised ? 'bg-amber-surface text-amber-ink' : 'bg-brand-soft text-brand-deep';

  return (
    <section className="space-y-3 rounded-panel border border-line bg-surface p-4">
      <h2 className="text-section font-bold"><Message id="intake.riskTitle" lang={lang} params={{}} /></h2>
      <div className={`space-y-2 rounded-control p-3 ${tone}`}>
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
        <>
          {(!flagged || category === 'high') && (
            <p className="text-body"><Message id={`intake.risk.${category}.advice`} lang={lang} params={{}} /></p>
          )}
          <a className="inline-flex min-h-tap items-center text-body font-semibold text-brand underline underline-offset-4"
            href={guidance.citation}>
            <Message id="intake.risk.citation" lang={lang} params={{}} />
          </a>
        </>
      )}
      <p className="border-t border-line pt-3 text-body text-muted-ink">
        <Message id={!flagged && guidance.scholarReview.value && category !== 'incomplete'
          ? `intake.religious.${category}` : 'safety.religious.ask-a-scholar'} lang={lang} params={{}} />
      </p>
    </section>
  );
}
