import { redirect } from 'next/navigation';
import { screenPage } from '../../../components/shell/screen-page';
import { loadWaitingCase } from '../../../lib/intake/server';
import { isShellLanguage, screenHref } from '../../../lib/shell/routes';

const ApprovedPlan = screenPage('plan');

export default async function PlanPage(props: { params: Promise<{ lang: string }> }) {
  const { lang } = await props.params;
  if (isShellLanguage(lang) && (await loadWaitingCase()).kind === 'ready') redirect(screenHref('draft', lang));
  return ApprovedPlan(props);
}
