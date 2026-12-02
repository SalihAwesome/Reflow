'use client';

import { CalendarClock, Copy, Link as LinkIcon, UserRound } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { z } from 'zod';
import settings from '../../generated/shared/caregiver.json';
import { inviteTokenSchema } from '../../lib/caregiver/model';
import { caregiverHref } from '../../lib/caregiver/routes';
import { parseUtcTime } from '../../lib/contracts';
import { Message } from '../../lib/messages';
import type { PatientPlan } from '../../lib/patient-plan/model';
import { buildPatientDay, nextPatientDose, patientScheduleTime, type ScheduledLine } from '../../lib/patient-plan/schedule';
import type { ShellLanguage } from '../../lib/shell/routes';
import { cn } from '../../lib/utils';
import { ApprovedPreview, DoseQuantity, patientSlots } from '../patient-plan/day-view';
import { usePlanClock } from '../patient-plan/runtime';
import { Button } from '../ui/button';

const storageKey = 'reflow-caregiver-invitation';
const panel = 'grid gap-4 rounded-panel border border-line bg-surface p-5';

async function command(body: object) {
  const response = await fetch('/api/caregiver', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    const error = new Error('Caregiver request failed', { cause: response.status });
    throw error;
  }
  return response;
}

export function CreateInvitation({ lang }: { lang: ShellLanguage }) {
  const [link, setLink] = useState('');
  const [state, setState] = useState<'ready' | 'saving' | 'error' | 'copy-error' | 'copied'>('ready');
  async function create() {
    setState('saving');
    setLink('');
    try {
      const response = await command({ kind: 'invite' });
      const { token } = z.object({ token: inviteTokenSchema }).parse(await response.json());
      const url = new URL(caregiverHref(lang), window.location.origin);
      url.hash = new URLSearchParams({ invite: token }).toString();
      setLink(url.href);
      setState('ready');
    } catch {
      setState('error');
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setState('copied');
    } catch {
      setState('copy-error');
    }
  }
  return <section className={panel} aria-label={lang === 'ar' ? 'دعوة مقدم الرعاية' : 'Invite a caregiver'}>
    <p className="text-body text-muted-ink">
      <Message id="caregiver.inviteHelp" lang={lang} params={{ hours: settings.invitationLifetimeHours.value }} />
    </p>
    <Button onClick={create} disabled={state === 'saving'} className="justify-self-start">
      <LinkIcon size={20} aria-hidden="true" /><Message id={state === 'saving' ? 'caregiver.busy' : 'caregiver.invite'} lang={lang} params={{}} />
    </Button>
    {link && <div className="grid gap-2">
      <label className="grid gap-1 text-ui font-semibold">
        <Message id="caregiver.link" lang={lang} params={{}} />
        <input readOnly type="text" value={link} dir="ltr" onFocus={(event) => event.currentTarget.select()}
          className="min-h-tap w-full min-w-0 rounded-control border border-line-strong bg-canvas px-3 text-body font-normal" />
      </label>
      <Button variant="outline" onClick={copy} className="justify-self-start">
        <Copy size={20} aria-hidden="true" className="text-brand" /><Message id="caregiver.copy" lang={lang} params={{}} />
      </Button>
    </div>}
    {state === 'copied' && <p role="status" className="text-body font-semibold text-green-ink"><Message id="caregiver.copied" lang={lang} params={{}} /></p>}
    {state === 'error' && <p role="alert" className="text-body text-red-ink"><Message id="caregiver.error" lang={lang} params={{}} /></p>}
    {state === 'copy-error' && <p role="alert" className="text-body text-red-ink"><Message id="caregiver.copyError" lang={lang} params={{}} /></p>}
  </section>;
}

export function ReceiveInvitation({ lang, role, accountName, accountId }: {
  lang: ShellLanguage; role: 'patient' | 'caregiver' | null; accountName: string | null; accountId: string | null;
}) {
  const router = useRouter();
  const [token, setToken] = useState<string | null>(null);
  const [state, setState] = useState<'ready' | 'saving' | 'error' | 'invalid' | 'accepted'>('ready');
  const [patientName, setPatientName] = useState<string | null>(null);
  const [previewAttempt, setPreviewAttempt] = useState(0);
  useEffect(() => {
    const timer = setTimeout(() => {
      const hash = new URLSearchParams(window.location.hash.slice(1));
      const incoming = hash.get('invite');
      try {
        if (incoming !== null) {
          window.history.replaceState(null, '', window.location.pathname + window.location.search);
          const parsed = inviteTokenSchema.safeParse(incoming);
          if (!parsed.success) {
            sessionStorage.removeItem(storageKey);
            setState('invalid');
            setToken(null);
            return;
          }
          sessionStorage.setItem(storageKey, parsed.data);
        }
        const stored = inviteTokenSchema.safeParse(sessionStorage.getItem(storageKey));
        setToken(stored.success ? stored.data : null);
      } catch {
        const parsed = inviteTokenSchema.safeParse(incoming);
        setToken(parsed.success ? parsed.data : null);
      }
    }, 0);
    return () => clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (!token || role !== 'caregiver') return;
    let current = true;
    async function preview() {
      setPatientName(null);
      try {
        const response = await command({ kind: 'preview', token });
        const result = z.object({ patientName: z.string() }).parse(await response.json());
        if (current) {
          setPatientName(result.patientName);
          setState('ready');
        }
      } catch (error) {
        if (current) setState(error instanceof Error && error.cause === 409 ? 'invalid' : 'error');
      }
    }
    void preview();
    return () => { current = false; };
  }, [token, role, accountId, previewAttempt]);
  async function accept() {
    setState('saving');
    try {
      await command({ kind: 'accept', token });
      try { sessionStorage.removeItem(storageKey); } catch { /* Private browsing can disable storage. */ }
      setState('accepted');
      setToken(null);
      router.refresh();
    } catch (error) {
      setState(error instanceof Error && error.cause === 409 ? 'invalid' : 'error');
    }
  }
  if (state === 'accepted') return <p role="status" className="rounded-panel bg-green-surface px-4 py-3 text-body font-semibold text-green-ink"><Message id="caregiver.accepted" lang={lang} params={{}} /></p>;
  if (!token) return state === 'invalid' ? <p role="alert" className="rounded-panel bg-red-surface px-4 py-3 text-body font-semibold text-red-ink">
    <Message id="caregiver.invalid" lang={lang} params={{}} />
  </p> : null;
  return <section className={panel}>
    <h2 className="flex items-center gap-2 text-section font-semibold">
      <UserRound size={22} aria-hidden="true" className="text-muted-ink" /><Message id="caregiver.readyInvite" lang={lang} params={{}} />
    </h2>
    <p className="text-body text-muted-ink"><Message id="caregiver.acceptHelp" lang={lang} params={{}} /></p>
    {(accountName || patientName) && <dl className="divide-y divide-line border-y border-line text-body">
      {accountName && <div className="flex flex-wrap items-baseline justify-between gap-x-3 py-2">
        <dt className="text-muted-ink"><Message id="caregiver.account" lang={lang} params={{}} /></dt>
        <dd className="min-w-0 wrap-anywhere font-semibold"><bdi>{accountName}</bdi></dd>
      </div>}
      {patientName && <div className="flex flex-wrap items-baseline justify-between gap-x-3 py-2">
        <dt className="text-muted-ink"><Message id="caregiver.for" lang={lang} params={{}} /></dt>
        <dd className="min-w-0 wrap-anywhere font-semibold"><bdi>{patientName}</bdi></dd>
      </div>}
    </dl>}
    {role === 'caregiver' ? <Button onClick={accept} disabled={!patientName || state === 'saving' || state === 'invalid'} className="justify-self-start">
      <Message id={state === 'saving' ? 'caregiver.busy' : 'caregiver.accept'} lang={lang} params={{}} />
    </Button> : <p className="text-body text-muted-ink"><Message id="caregiver.caregiverRequired" lang={lang} params={{}} /></p>}
    {(state === 'error' || state === 'invalid') && <p role="alert" className="text-body text-red-ink">
      <Message id={state === 'invalid' ? 'caregiver.invalid' : 'caregiver.error'} lang={lang} params={{}} />
    </p>}
    {state === 'error' && <Button variant="outline" onClick={() => setPreviewAttempt((attempt) => attempt + 1)} className="justify-self-start">
      <Message id="caregiver.refresh" lang={lang} params={{}} />
    </Button>}
  </section>;
}

export function RemoveCaregiver({ id, lang }: { id: string; lang: ShellLanguage }) {
  const router = useRouter();
  const [state, setState] = useState<'ready' | 'saving' | 'error'>('ready');
  async function revoke() {
    setState('saving');
    try {
      await command({ kind: 'revoke', id });
      router.refresh();
    } catch {
      setState('error');
    }
  }
  return <div className="grid gap-2">
    <Button variant="outline" onClick={revoke} disabled={state === 'saving'}
      className="justify-self-start text-red-ink hover:border-red-ink hover:bg-red-surface active:bg-red-surface">
      <Message id={state === 'saving' ? 'caregiver.busy' : 'caregiver.revoke'} lang={lang} params={{}} />
    </Button>
    {state === 'error' && <p role="alert" className="text-body text-red-ink"><Message id="caregiver.error" lang={lang} params={{}} /></p>}
  </div>;
}

type DoseGroup = { key: string; slot: ScheduledLine['slot']; time?: number; lines: ScheduledLine[] };

function group(entries: { line: ScheduledLine; time?: number }[]) {
  const groups = new Map<string, DoseGroup>();
  for (const { line, time } of entries) {
    const key = time === undefined ? String(line.slot) : String(time);
    const found = groups.get(key) ?? { key, slot: line.slot, time, lines: [] };
    found.lines.push(line);
    groups.set(key, found);
  }
  return [...groups.values()];
}

// The shared plan as today's board: one row per dose time, the next one lit.
export function SharedDoses({ plan, city, fake, lang }: { plan: PatientPlan; city: string; fake: boolean; lang: ShellLanguage }) {
  const { time, clockUnavailable } = usePlanClock();
  const at = time && patientScheduleTime(city, plan, time, fake);
  const day = at && buildPatientDay(city, [plan], at);
  if (clockUnavailable || (at && !day?.today.length)) return <ApprovedPreview plan={plan} lang={lang} />;
  const next = at && nextPatientDose(day, at);
  const order = (slot: ScheduledLine['slot']) => slot === null ? patientSlots.length : patientSlots.findIndex(({ id }) => id === slot);
  const rows = day ? group(day.today)
    : group(plan.lines.filter((line) => line.kind === 'scheduled').map((line) => ({ line })))
      .sort((left, right) => order(left.slot) - order(right.slot));
  const unscheduled = plan.lines.filter((line) => line.kind !== 'scheduled');

  return <ul className="divide-y divide-line overflow-hidden rounded-panel border border-line bg-surface">
    {rows.map((row) => {
      const lit = row.time !== undefined && row.time === next?.time;
      const past = row.time !== undefined && at && row.time < at.getTime();
      const Icon = patientSlots.find(({ id }) => id === row.slot)?.Icon ?? CalendarClock;
      return <li key={row.key} className={cn('flex items-start gap-3 px-4 py-3', lit && 'on-board bg-board text-board-ink', past && 'text-muted-ink')}>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 font-display text-body font-semibold">
            <Icon size={20} aria-hidden="true" className={cn('shrink-0', lit ? 'text-board-muted' : 'text-muted-ink')} />
            <Message id={row.slot ? 'plan.slot.' + row.slot : plan.scheduleKind === 'normal' ? 'ramadan.normal' : 'patient-plan.fixed'} lang={lang} params={{}} />
          </p>
          <ul className={cn('mt-1 space-y-1 text-ui', lit ? 'text-board-muted' : 'text-muted-ink')}>
            {row.lines.map((line) => <li key={line.id} className="flex flex-wrap items-baseline gap-x-2">
              <bdi className={cn('wrap-anywhere font-semibold', lit ? 'text-board-ink' : !past && 'text-ink')}>{line.name}</bdi>
              <DoseQuantity line={line} lang={lang} />
            </li>)}
          </ul>
        </div>
        {row.time === undefined
          ? <span aria-hidden="true" className="h-7 w-16 shrink-0 rounded-control bg-line/60" />
          : <span dir="ltr" className={'board-figures shrink-0 text-time font-semibold tabular-nums '
            + (lit ? 'text-lamp' : past ? 'text-muted-ink' : 'text-ink')}>
            <Message id="patient-plan.time" lang={lang} params={{ time: parseUtcTime(new Date(row.time).toISOString()) }} />
          </span>}
      </li>;
    })}
    {unscheduled.map((line) => <li key={line.id} className="px-4 py-3">
      <p className="wrap-anywhere text-body font-semibold"><bdi>{line.name}</bdi></p>
      <p className="text-ui text-muted-ink">
        <Message id={line.kind === 'waiting-for-prescriber' ? 'plan.line.waiting-for-doctor' : 'plan.line.pharmacist-decides'} lang={lang} params={{}} />
      </p>
    </li>)}
  </ul>;
}
