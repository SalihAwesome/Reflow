'use client';

import { Bluetooth, FlaskConical, Play, Watch } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { BandRequestError, bandPost, loadBandState, startBandClock } from '../../lib/band/client';
import { connectBand, type BandConnectionStatus } from '../../lib/band/connection';
import { emptyBandState } from '../../lib/band/contract';
import { bandSchedule, scheduledDay } from '../../lib/band/schedule';
import type { WearingOffPoint } from '../../lib/band/wearing-off';
import {
  chooseBand, readRecording, recordingFileLimit, recordingSource, simulatedSource, type BandSource,
} from '../../lib/band/source';
import { decodeTelemetry, packetHex, type BandAlertEvent, type Summary, type Telemetry } from '../../lib/band/telemetry';
import type { BandScene } from '../../lib/band/sim';
import { renderTemplate } from '../../lib/messages';
import { now } from '../../lib/clock';
import { shellCopy } from '../../lib/shell/copy';
import type { ShellLanguage } from '../../lib/shell/routes';
import { cn } from '../../lib/utils';
import { Button } from '../ui/button';
import { BandAlerts } from './alerts';
import { BandTrends } from './trends';
import { WearingOffCurve } from './wearing-off';

const scenes: [BandScene, string][] = [
  ['rest', 'rest'], ['lowSugarWarning', 'low-sugar'], ['fall', 'fall'],
  ['threeTaps', 'sos'], ['wearingOff', 'wearing-off'],
];

type Pending = { versionId: string; source: string; hex: string };

const statusTone: Record<BandConnectionStatus, string> = {
  idle: 'bg-canvas text-muted-ink',
  connecting: 'bg-amber-surface text-amber-ink',
  reconnecting: 'bg-amber-surface text-amber-ink',
  connected: 'bg-green-surface text-green-ink',
};

export function BandPatient({ lang }: { lang: ShellLanguage }) {
  const copy = (key: string) => renderTemplate('band.' + key, {}, lang);
  const [state, setState] = useState(emptyBandState);
  const [reading, setReading] = useState({ loading: true, error: false });
  const [status, setStatus] = useState<BandConnectionStatus>('idle');
  const [simulated, setSimulated] = useState<boolean | null>(null);
  const [scene, setScene] = useState<BandScene>('lowSugarWarning');
  const [local, setLocal] = useState<Telemetry[]>([]);
  const [acknowledged, setAcknowledged] = useState<string[]>([]);
  const [message, setMessage] = useState<string>();
  const [time, setTime] = useState<number>();
  const [playhead, setPlayhead] = useState<number>();
  const [curve, setCurve] = useState<{ points: WearingOffPoint[]; status: 'loading' | 'ready' | 'error' }>({
    points: [], status: 'loading',
  });
  const model = useRef({
    state: emptyBandState,
    source: undefined as BandSource | undefined,
    clock: undefined as ReturnType<typeof startBandClock> | undefined,
    connection: undefined as ReturnType<typeof connectBand> | undefined,
    pending: new Map<string, Pending>(),
    receipts: new Map<string, string>(),
    sending: undefined as Promise<void> | undefined,
    selection: 0,
    live: false,
  });

  useEffect(() => {
    const current = model.current;
    current.live = true;
    current.clock = startBandClock(async (clock) => {
      const now = clock.correctedUtcMs + clock.demoOffsetMs;
      const next = await loadBandState(now);
      if (!current.live) return;
      if (current.state.plan?.id !== next.plan?.id) {
        setCurve({ points: [], status: 'loading' });
        const previous = current.state.plan?.id;
        if (previous) {
          current.pending.clear();
          current.receipts.clear();
          setLocal([]);
          setAcknowledged([]);
        }
      }
      current.state = next;
      setTime(now);
      setState(next);
      setReading({ loading: false, error: false });
      void current.connection?.update().catch(() => {});
      if (!next.plan?.lines.some(({ drugClass }) => drugClass === 'levodopa')) return;
      try {
        const { points, raised } = await bandPost<{ points: WearingOffPoint[]; raised: boolean }>({
          operation: 'wearing-off', day: scheduledDay(now),
        });
        if (!current.live) return;
        setCurve({ points, status: 'ready' });
        if (raised) current.clock?.refresh();
      } catch {
        if (current.live) setCurve({ points: [], status: 'error' });
      }
    }, () => setReading({ loading: false, error: true }));
    return () => {
      current.live = false;
      current.selection++;
      current.clock?.close();
      current.connection?.close();
    };
  }, []);

  function flush() {
    const current = model.current;
    if (current.sending || !current.live) return current.sending;
    async function send() {
      for (const [wireId, queued] of current.pending) {
        if (!current.live) break;
        try {
          const { id } = await bandPost<{ id: string }>({
            operation: 'relay', versionId: queued.versionId, source: queued.source, hex: queued.hex,
          });
          if (!current.live || current.pending.get(wireId) !== queued) continue;
          current.receipts.set(wireId, id);
          current.pending.delete(wireId);
          setLocal((items) => items.map((item) => item.id === wireId ? { ...item, id } : item));
          setAcknowledged((items) => items.map((item) => item === wireId ? id : item));
          setMessage((previous) => previous === 'sync-error' ? undefined : previous);
          current.clock?.refresh();
        } catch (error) {
          if (error instanceof BandRequestError && [400, 403, 409].includes(error.status)) {
            current.pending.delete(wireId);
            current.clock?.refresh();
          }
          setMessage('sync-error');
          break;
        }
      }
    }
    current.sending = send().finally(() => { current.sending = undefined; });
    return current.sending;
  }

  useEffect(() => {
    function retry() { void flush(); }
    const timer = setInterval(retry, 10_000);
    window.addEventListener('online', retry);
    return () => {
      clearInterval(timer);
      window.removeEventListener('online', retry);
    };
  }, []);

  function stop() {
    const current = model.current;
    current.selection++;
    current.connection?.close();
    current.connection = undefined;
    current.source = undefined;
    setStatus('idle');
    setSimulated(null);
    setPlayhead(undefined);
  }

  function start(source: BandSource) {
    const current = model.current;
    current.connection?.close();
    current.source = source;
    setSimulated(source.simulated);
    setPlayhead(undefined);
    setMessage(undefined);
    current.connection = connectBand(source, () => {
      const clock = current.clock?.read() ?? { correctedUtcMs: now().getTime(), demoOffsetMs: 0 };
      const plan = current.state.plan;
      return {
        clock, raw: false,
        plan: plan ? {
          drugClasses: plan.lines.flatMap(({ drugClass }) => drugClass ? [drugClass] : []),
          doseTimesMs: bandSchedule(plan.city, plan.lines, clock.correctedUtcMs + clock.demoOffsetMs),
        } : { drugClasses: [], doseTimesMs: [] },
      };
    }, ({ bytes }) => {
      if (current.source !== source) return;
      const item = decodeTelemetry('', source.key, bytes);
      if (!item || (item.kind === 'event' && item.type === 'wearingOff')) return;
      const versionId = current.state.plan?.id;
      if (item.simulated && !current.state.fake) return;
      const knownId = current.receipts.get(item.id);
      const shown = knownId ? { ...item, id: knownId } : item;
      setLocal((items) => items.some(({ id }) => shown.id === id) ? items : [...items, shown]);
      if (source.simulated) setPlayhead(item.timeMs);
      if (versionId && !knownId) {
        if (!current.pending.has(item.id)) current.pending.set(item.id, { versionId, source: source.key, hex: packetHex(bytes) });
        void flush();
      }
    }, (value) => {
      setStatus(value);
      if (value === 'connected') void flush();
    });
  }

  async function pair() {
    const id = ++model.current.selection;
    setMessage(undefined);
    try {
      const source = await chooseBand();
      if (model.current.selection === id) start(source);
      else source.close();
    } catch (error) {
      if (model.current.selection !== id) return;
      if (error instanceof DOMException && error.name === 'NotFoundError') return;
      setMessage('error');
    }
  }

  async function replay(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    const id = ++model.current.selection;
    try {
      if (file.size > recordingFileLimit) throw new Error('Recording is too large');
      const recording = readRecording(JSON.parse(await file.text()));
      if (model.current.selection === id) start(recordingSource(recording));
    } catch {
      if (model.current.selection === id) setMessage('bad-file');
    }
  }

  async function acknowledge(id: string) {
    const current = model.current;
    if (current.pending.has(id)) {
      // Keep the alert visible until its durable receipt can also be acknowledged.
      await flush();
      const receipt = current.receipts.get(id);
      if (!receipt) { setMessage('sync-error'); return; }
      id = receipt;
    }
    if (state.events.some((event) => event.id === id) || [...current.receipts.values()].includes(id)) {
      try { await bandPost({ operation: 'acknowledge', id }); }
      catch { setMessage('sync-error'); return; }
    }
    setAcknowledged((items) => [...items, id]);
  }

  const summaries = new Map<string, Summary>(state.summaries.map((item) => [item.id, item]));
  const events = new Map<string, BandAlertEvent>(state.events.map((item) => [item.id, item]));
  for (const item of local) {
    if (item.kind === 'summary') summaries.set(item.id, item);
    else events.set(item.id, item);
  }
  const hasSource = simulated !== null;
  const bluetooth = typeof navigator !== 'undefined' && 'bluetooth' in navigator;

  const tone = simulated ? 'bg-simulated-surface text-simulated-ink' : statusTone[status];
  const notice = reading.loading || reading.error || message;
  const actions = hasSource || (!reading.loading && !reading.error);

  return (
    <div className="space-y-8">
      <h1 className="text-title font-semibold">{shellCopy[lang].screens.devices[0]}</h1>
      <section className="divide-y divide-line overflow-hidden rounded-panel border border-line bg-surface shadow-lift">
        <div className="flex items-center gap-3 px-4 py-4">
          <span className={cn('grid size-12 shrink-0 place-items-center rounded-control', tone)}>
            <Watch size={24} aria-hidden="true" />
          </span>
          <div role="status" className="min-w-0 flex-1">
            <p className={cn('text-body font-semibold', simulated && 'text-simulated-ink')}>{copy(simulated ? 'simulated' : status)}</p>
            {simulated && <p className="text-ui text-muted-ink">{copy(status)}</p>}
          </div>
        </div>
        {notice && <div className="space-y-3 px-4 py-3">
          {reading.loading && <p role="status" className="text-body text-muted-ink">{copy('loading')}</p>}
          {reading.error && <>
            <p role="alert" className="text-body text-red-ink">{copy('load-error')}</p>
            <Button variant="outline" onClick={() => model.current.clock?.refresh()}>{copy('retry')}</Button>
          </>}
          {message && <p role="status" className="text-body text-amber-ink">{copy(message)}</p>}
        </div>}
        {actions && <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-4">
          {hasSource
            ? <Button variant="outline" onClick={stop}>{copy(simulated ? 'stop-preview' : 'disconnect')}</Button>
            : <>
              {state.plan
                ? bluetooth
                  ? <Button className="gap-2" onClick={() => { void pair(); }}><Bluetooth size={20} aria-hidden="true" />{copy('pair')}</Button>
                  : <p className="text-body text-muted-ink">{copy('unsupported')}</p>
                : !state.canRecord && <p className="text-body text-muted-ink">{copy('active-required')}</p>}
              {state.canRecord && <Link className="inline-flex min-h-tap items-center font-semibold text-brand underline" href={'/' + lang + '/console/band'}>{copy('console-link')}</Link>}
            </>}
        </div>}
      </section>
      <BandAlerts lang={lang} events={[...events.values()].sort((a, b) => b.timeMs - a.timeMs)}
        acknowledged={acknowledged} acknowledge={(id) => { void acknowledge(id); }} />
      {state.plan?.lines.some(({ drugClass }) => drugClass === 'levodopa') &&
        <WearingOffCurve lang={lang} simulated={simulated} {...curve} retry={() => model.current.clock?.refresh()} />}
      <BandTrends lang={lang} timeMs={playhead ?? time ?? 0} summaries={[...summaries.values()]} simulated={simulated} />
      {state.fake && (!hasSource || simulated) && !reading.loading && !reading.error &&
        <section className="space-y-3" aria-labelledby="band-preview">
          <h2 id="band-preview" className="flex items-center gap-2 text-section font-semibold">
            <FlaskConical size={22} aria-hidden="true" className="text-muted-ink" />{copy('preview')}
          </h2>
          <div className="divide-y divide-line overflow-hidden rounded-panel border border-line bg-surface">
            <div className="flex flex-wrap gap-2 px-4 py-4">
              <select aria-label={copy('preview')} className="min-h-tap min-w-0 flex-1 rounded-control border border-line-strong bg-paper px-3 text-body"
                value={scene} onChange={(event) => setScene(event.target.value as BandScene)}>
                {scenes.map(([value, label]) => <option value={value} key={value}>{copy(label)}</option>)}
              </select>
              <Button className="gap-2" onClick={() => {
                const clock = model.current.clock?.read();
                start(simulatedSource(scene, clock ? clock.correctedUtcMs + clock.demoOffsetMs : now().getTime()));
              }}><Play size={18} aria-hidden="true" />{copy('play-scene')}</Button>
            </div>
            <label className="block space-y-1 px-4 py-4 text-ui font-semibold">
              <span className="block">{copy('replay')}</span>
              <input type="file" accept=".json,application/json"
                className="block min-h-tap w-full rounded-control border border-line-strong bg-paper p-1 text-ui font-normal file:me-3 file:min-h-10 file:cursor-pointer file:rounded-control file:border-0 file:bg-brand-soft file:px-3 file:font-semibold file:text-brand"
                onChange={(event) => { void replay(event); }} />
            </label>
          </div>
        </section>
      }
    </div>
  );
}
