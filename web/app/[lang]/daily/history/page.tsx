import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, ListChecks, RefreshCw } from 'lucide-react';
import { RecordHistory } from '../../../../components/daily-use/history';
import { PrintReport } from '../../../../components/daily-use/print-report';
import { PharmacyContact } from '../../../../components/patient-plan/pharmacy-contact';
import { ShellFrame } from '../../../../components/shell/frame';
import { Notice } from '../../../../components/shell/notice';
import { PageHeader } from '../../../../components/shell/page-header';
import { buttonVariants } from '../../../../components/ui/button';
import { requireRole } from '../../../../lib/accounts/server';
import { dayStart } from '../../../../lib/daily-use/history';
import { formatDay, historyCopy } from '../../../../lib/daily-use/history-copy';
import { loadPatientRecord } from '../../../../lib/daily-use/record';
import { loadPharmacy } from '../../../../lib/patient-plan/pharmacy';
import { loadPatientPlan } from '../../../../lib/patient-plan/server';
import { historyHref, isShellLanguage, screenHref } from '../../../../lib/shell/routes';
import { pageMetadata } from '../../../../lib/shell/page-metadata';

export const generateMetadata = pageMetadata('/daily/history');

const days = 30;

export default async function HistoryPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isShellLanguage(lang)) notFound();
  const plan = await loadPatientPlan();
  if (plan.kind !== 'ready') await requireRole(lang, 'history');
  const [loaded, pharmacy] = plan.kind === 'ready'
    ? await Promise.all([loadPatientRecord(plan.plan.patientId, days), loadPharmacy()]) : [null, null];
  const copy = historyCopy[lang];
  const ready = loaded?.kind === 'ready' ? loaded : null;
  const from = ready && Date.parse(dayStart(new Date(ready.at), ready.record.city, days - 1));
  const date = { day: 'numeric', month: 'long', year: 'numeric' } as const;
  const pharmacist = ready?.record.versions.at(-1)?.plan.pharmacist;

  return <ShellFrame lang={lang} screen="daily" alternateHref={historyHref(lang === 'en' ? 'ar' : 'en')}>
    <div className="space-y-6">
      <div className="space-y-3">
        <Link href={screenHref('daily', lang)} className="inline-flex min-h-tap items-center gap-2 text-body font-semibold text-brand-deep underline underline-offset-4 print:hidden">
          <ArrowLeft size={20} aria-hidden="true" className="directional-icon shrink-0" />{copy.back}
        </Link>
        <PageHeader lang={lang} title={copy.title} intro={copy.intro} fake={ready?.record.fake} />
        {!!ready?.days.length && <PrintReport lang={lang} />}
      </div>
      {ready && from && ready.days.length > 0 ? <>
        <dl className="hidden gap-1 text-body print:grid">
          {([[copy.patient, ready.record.name],
            [copy.period, formatDay(from, lang, date) + ' – ' + formatDay(ready.at, lang, date)],
            [copy.approvedBy, pharmacist]] as const).map(([label, value]) => value && <div key={label} className="flex gap-2">
            <dt className="text-muted-ink">{label}:</dt><dd className="font-semibold"><bdi>{value}</bdi></dd>
          </div>)}
        </dl>
        <RecordHistory loaded={ready} from={from} lang={lang} />
        <p className="hidden text-body text-muted-ink print:block">{copy.selfReported}</p>
        <PharmacyContact pharmacy={pharmacy} lang={lang} />
      </> : ready ? <Notice Icon={ListChecks} action={<Link href={screenHref('daily', lang)} className={buttonVariants({ className: 'text-body' })}>
        {copy.openLog}
      </Link>}>{copy.empty}</Notice>
        : <Notice Icon={RefreshCw} alert action={<Link href={historyHref(lang)} prefetch={false} className={buttonVariants({ className: 'text-body' })}>
          {copy.retry}
        </Link>}>{copy.error}</Notice>}
    </div>
  </ShellFrame>;
}
