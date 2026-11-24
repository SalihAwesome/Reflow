import Link from 'next/link';
import { notFound } from 'next/navigation';
import { TagBinder } from '../../../components/tag-service/binder';
import { ShellFrame } from '../../../components/shell/frame';
import { StatusTag } from '../../../components/shell/status-tag';
import { buttonVariants } from '../../../components/ui/button';
import { parseUtcTime } from '../../../lib/contracts';
import { Message } from '../../../lib/messages';
import { shellCopy } from '../../../lib/shell/copy';
import { isShellLanguage, screenHref } from '../../../lib/shell/routes';
import { loadPatientTags } from '../../../lib/tag-service/server';

export default async function DevicesPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isShellLanguage(lang)) notFound();
  const state = await loadPatientTags();
  const boxes = state.kind === 'ready' ? state.boxes : [];
  const linked = boxes.filter((box) => box.linked);
  const notice = state.kind === 'sign-in' ? ['signin', 'profile', 'profile'] as const
    : state.kind === 'unavailable' ? ['unavailable', 'devices', 'retry'] as const
      : ['empty', 'scan', 'scan-medicine'] as const;

  return <ShellFrame lang={lang} screen="devices">
    <h1 className="text-title font-bold">{shellCopy[lang].screens.devices[0]}</h1>
    <section className="mt-5 space-y-4" aria-labelledby="tags-heading">
      <h2 id="tags-heading" className="text-section font-bold"><Message id="tag-device.heading" lang={lang} params={{}} /></h2>
      {linked.length > 0 && <ul className="divide-y divide-line rounded-panel border border-line bg-surface px-4">
        {linked.map((box) => <li key={box.id} className="space-y-1 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-body font-semibold"><bdi>{box.name}</bdi></p>
            {box.simulated && <StatusTag kind="simulated" lang={lang} />}
          </div>
          <p className="text-ui text-muted-ink"><Message id="tag-device.linked" lang={lang} params={{}} /></p>
          {box.lastPickup && <p className="text-body"><Message id="tag-device.last-pickup" lang={lang}
            params={{ time: parseUtcTime(new Date(box.lastPickup).toISOString()) }} /></p>}
        </li>)}
      </ul>}
      {boxes.length > 0 ? <TagBinder boxes={boxes} lang={lang} /> : <div className="space-y-3 rounded-panel border border-line bg-surface p-4">
        <p className="text-body" role={state.kind === 'unavailable' ? 'alert' : undefined}>
          <Message id={'tag-device.' + notice[0]} lang={lang} params={{}} />
        </p>
        <Link href={screenHref(notice[1], lang)} className={buttonVariants()} prefetch={false}>
          <Message id={'tag-device.' + notice[2]} lang={lang} params={{}} />
        </Link>
      </div>}
    </section>
  </ShellFrame>;
}
