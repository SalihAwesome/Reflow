import { notFound, redirect } from 'next/navigation';
import { HealthForm } from '../../../components/intake/health-form';
import { IntakeRouteState } from '../../../components/intake/route-state';
import { ShellFrame } from '../../../components/shell/frame';
import { requireRole } from '../../../lib/accounts/server';
import { loadHealth } from '../../../lib/intake/server';
import { Message } from '../../../lib/messages';
import { isShellLanguage, screenHref } from '../../../lib/shell/routes';
import { pageMetadata } from '../../../lib/shell/page-metadata';

export const generateMetadata = pageMetadata('/health');

export default async function HealthPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isShellLanguage(lang)) notFound();
  const state = await loadHealth();
  if (state.kind !== 'ready') {
    await requireRole(lang, 'health');
    return <IntakeRouteState lang={lang} screen="health" state={state.kind} />;
  }
  if (state.intake.submitted) redirect(screenHref('draft', lang));

  return (
    <ShellFrame lang={lang} screen="health">
      <div className="space-y-5">
        <header className="space-y-2">
          <h1 className="text-title font-bold"><Message id="intake.title" lang={lang} params={{}} /></h1>
          <p className="text-body text-muted-ink"><Message id="intake.intro" lang={lang} params={{}} /></p>
        </header>
        <HealthForm key={state.intake.id + (state.patient.sex ?? '')} lang={lang} intakeId={state.intake.id}
          sex={state.patient.sex} pharmacyName={state.pharmacy.name} />
      </div>
    </ShellFrame>
  );
}
