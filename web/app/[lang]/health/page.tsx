import { notFound, redirect } from 'next/navigation';
import { HealthForm } from '../../../components/intake/health-form';
import { IntakeRouteState } from '../../../components/intake/route-state';
import { ShellFrame } from '../../../components/shell/frame';
import { loadHealth } from '../../../lib/intake/server';
import { Message } from '../../../lib/messages';
import { isShellLanguage, screenHref } from '../../../lib/shell/routes';

export default async function HealthPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isShellLanguage(lang)) notFound();
  const state = await loadHealth();
  if (state.kind !== 'ready') return <IntakeRouteState lang={lang} screen="health" state={state.kind} />;
  if (state.intake.submitted) redirect(screenHref('draft', lang));

  return (
    <ShellFrame lang={lang} screen="health">
      <div className="space-y-5">
        <header className="space-y-2">
          <h1 className="text-title font-semibold"><Message id="intake.title" lang={lang} params={{}} /></h1>
          <p className="text-body text-muted-ink"><Message id="intake.intro" lang={lang} params={{}} /></p>
        </header>
        <HealthForm lang={lang} intakeId={state.intake.id} pharmacyName={state.pharmacy.name} />
      </div>
    </ShellFrame>
  );
}
