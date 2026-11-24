'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Clock3 } from 'lucide-react';
import { saveDose } from '../../lib/daily-use/actions';
import type { DoseLogEntry, DoseUpdate } from '../../lib/daily-use/occurrence';
import { parseUtcTime } from '../../lib/contracts';
import { Message } from '../../lib/messages';
import type { ShellLanguage } from '../../lib/shell/routes';
import { Button } from '../ui/button';

export type DailyDose = Omit<DoseUpdate, 'status'> & { id: string; name: string; log: DoseLogEntry | undefined };

function DoseRow({ lang, dose }: { lang: ShellLanguage; dose: DailyDose }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  async function mark(status: DoseUpdate['status']) {
    const { versionId, lineId, scheduledAt } = dose;
    setPending(true);
    const saved = await saveDose({ versionId, lineId, scheduledAt, status }).catch(() => false);
    setFailed(!saved);
    setPending(false);
    if (saved) router.refresh();
  }

  return <li className="space-y-2 py-4">
    <div>
      <p className="text-body font-semibold"><bdi>{dose.name}</bdi></p>
      <p className="text-ui text-muted-ink"><Message id="daily-use.dose-time" lang={lang}
        params={{ time: parseUtcTime(dose.scheduledAt) }} /></p>
    </div>
    {dose.log?.taken_at && <p role="status" className="text-body text-green-ink">
      <Message id={dose.log.source === 'tag' ? 'daily-use.taken-by-tag' : 'daily-use.taken-at'} lang={lang}
        params={{ time: parseUtcTime(dose.log.taken_at) }} />
    </p>}
    {dose.log?.status === 'not-taken' && <p role="status" className="text-body text-muted-ink">
      <Message id="daily-use.not-taken" lang={lang} params={{}} />
    </p>}
    <div className="flex flex-wrap gap-2">
      <Button disabled={pending || (dose.log?.status === 'taken' && dose.log.source === 'patient')}
        onClick={() => void mark('taken')} className="grow">
        <Message id="daily-use.taken" lang={lang} params={{}} />
      </Button>
      <Button variant="inverse" disabled={pending || dose.log?.status === 'not-taken'} onClick={() => void mark('not-taken')}
        className="grow border border-line">
        <Message id="daily-use.not-taken" lang={lang} params={{}} />
      </Button>
    </div>
    {pending && <p role="status"><Message id="daily-use.saving" lang={lang} params={{}} /></p>}
    {failed && <p role="alert"><Message id="daily-use.save-error" lang={lang} params={{}} /></p>}
  </li>;
}

export function DailyDoses({ lang, doses }: { lang: ShellLanguage; doses: DailyDose[] | null }) {
  return <section aria-labelledby="daily-doses-heading" className="space-y-3">
    <h2 id="daily-doses-heading" className="flex items-center gap-2 text-section font-bold">
      <Clock3 size={21} aria-hidden="true" />
      <Message id="daily-use.doses" lang={lang} params={{}} />
    </h2>
    {doses?.length ? <ul className="divide-y divide-line rounded-panel border border-line bg-surface px-4">
      {doses.map((dose) => <DoseRow key={dose.id} lang={lang} dose={dose} />)}
    </ul> : <p className="rounded-panel border border-line bg-surface p-4 text-body text-muted-ink">
      <Message id={doses ? 'daily-use.dose-empty' : 'daily-use.schedule-unavailable'} lang={lang} params={{}} />
    </p>}
  </section>;
}
