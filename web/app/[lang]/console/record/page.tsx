import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, MessageSquare } from 'lucide-react';
import { z } from 'zod';
import { RecordHistory } from '../../../../components/daily-use/history';
import { ShellFrame } from '../../../../components/shell/frame';
import { StatusTag } from '../../../../components/shell/status-tag';
import { buttonVariants } from '../../../../components/ui/button';
import { requireRole } from '../../../../lib/accounts/server';
import { chatCopy } from '../../../../lib/chat/copy';
import { loadChatPatients } from '../../../../lib/chat/server';
import { dayStart } from '../../../../lib/daily-use/history';
import { historyCopy } from '../../../../lib/daily-use/history-copy';
import { loadPatientRecord } from '../../../../lib/daily-use/record';
import { monitorHref } from '../../../../lib/monitoring/routes';
import { loadMonitorViewer } from '../../../../lib/monitoring/server';
import { consoleChatHref, isShellLanguage, recordHref } from '../../../../lib/shell/routes';
import { pageMetadata } from '../../../../lib/shell/page-metadata';

export const generateMetadata = pageMetadata('/console/record');

const days = 7;
const panel = 'rounded-panel border border-line bg-surface p-4 text-body text-muted-ink';

export default async function RecordPage({ params, searchParams }: {
  params: Promise<{ lang: string }>; searchParams: Promise<{ patient?: string | string[] }>;
}) {
  const { lang } = await params;
  if (!isShellLanguage(lang)) notFound();
  const patient = z.uuid().safeParse((await searchParams).patient).data;
  const viewer = await loadMonitorViewer();
  const pharmacist = viewer.kind === 'ready' && viewer.viewer.role === 'pharmacist';
  if (!pharmacist) await requireRole(lang, 'record');
  const loaded = pharmacist && patient ? await loadPatientRecord(patient, days) : null;
  const copy = historyCopy[lang];
  const ready = loaded?.kind === 'ready' ? loaded : null;
  const chats = ready && patient ? await loadChatPatients() : null;

  return <ShellFrame lang={lang} screen="console" alternateHref={recordHref(lang === 'en' ? 'ar' : 'en', patient)}
    consolePage="monitor" consoleViewer={pharmacist ? 'pharmacist' : undefined}>
    <div className="space-y-6">
      <header className="space-y-1">
        <Link href={monitorHref(lang)} className="inline-flex min-h-tap items-center gap-2 text-ui font-semibold text-brand underline underline-offset-4">
          <ArrowLeft size={18} aria-hidden="true" className="directional-icon shrink-0" />{copy.board}
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-title font-bold wrap-anywhere">{ready ? <bdi>{ready.record.name}</bdi> : copy.record}</h1>
          {ready?.record.fake && <StatusTag lang={lang} kind="fake" />}
        </div>
        <p className="text-body text-muted-ink">{copy.recordIntro}</p>
        {patient && chats?.has(patient) && <Link href={consoleChatHref(lang, patient)} prefetch={false} className={buttonVariants()}>
          <MessageSquare size={18} aria-hidden="true" className="shrink-0" />{chatCopy[lang].open}
        </Link>}
      </header>
      {ready ? ready.days.length > 0
        ? <RecordHistory loaded={ready} from={Date.parse(dayStart(new Date(ready.at), ready.record.city, days - 1))} lang={lang} />
        : <p className={panel}>{copy.recordEmpty}</p>
        : loaded?.kind === 'forbidden' || (pharmacist && !patient) ? <p className={panel}>{copy.recordForbidden}</p>
          : <section className={panel + ' space-y-3'}>
            <p role="alert">{copy.recordError}</p>
            <Link href={recordHref(lang, patient)} prefetch={false} className={buttonVariants()}>{copy.retry}</Link>
          </section>}
    </div>
  </ShellFrame>;
}
