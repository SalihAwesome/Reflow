'use client';

import { Bluetooth, Circle, Download, Radio, Square } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { bandPost, loadBandState, startBandClock } from '../../lib/band/client';
import { connectBand, type BandConnectionStatus } from '../../lib/band/connection';
import { bandProtocol, decodeRecord } from '../../lib/band/protocol';
import { chooseBand, recordingPacketLimit, type Recording } from '../../lib/band/source';
import { packetHex } from '../../lib/band/telemetry';
import { renderTemplate } from '../../lib/messages';
import type { ShellLanguage } from '../../lib/shell/routes';
import { now } from '../../lib/clock';
import { cn } from '../../lib/utils';
import { Button } from '../ui/button';

type Capture = { id: string; started: number; recording: Recording };

const statusTone: Record<BandConnectionStatus, string> = {
  idle: 'bg-canvas text-muted-ink',
  connecting: 'bg-amber-surface text-amber-ink',
  reconnecting: 'bg-amber-surface text-amber-ink',
  connected: 'bg-green-surface text-green-ink',
};

export function BandRecorder({ lang }: { lang: ShellLanguage }) {
  const copy = (key: string) => renderTemplate('band.' + key, {}, lang);
  const [allowed, setAllowed] = useState<boolean>();
  const [status, setStatus] = useState<BandConnectionStatus>('idle');
  const [recording, setRecording] = useState(false);
  const [upload, setUpload] = useState<'idle' | 'saving' | 'failed' | 'saved'>('idle');
  const [saved, setSaved] = useState<Capture>();
  const [interrupted, setInterrupted] = useState(false);
  const [error, setError] = useState<string>();
  const current = useRef({
    clock: undefined as ReturnType<typeof startBandClock> | undefined,
    connection: undefined as ReturnType<typeof connectBand> | undefined,
    capture: undefined as Capture | undefined,
    pending: undefined as Capture | undefined,
    live: false,
    selection: 0,
  });

  useEffect(() => {
    const model = current.current;
    model.live = true;
    const clock = startBandClock(async ({ correctedUtcMs, demoOffsetMs }) => {
      const state = await loadBandState(correctedUtcMs + demoOffsetMs);
      if (!model.live) return;
      setAllowed(state.canRecord);
      if (state.canRecord) void model.connection?.update().catch(() => {});
      else {
        model.connection?.close();
        model.connection = undefined;
      }
    }, () => setError('load-error'));
    model.clock = clock;
    return () => {
      model.live = false;
      model.selection++;
      model.connection?.close();
      clock.close();
    };
  }, []);

  async function pair() {
    const model = current.current;
    const selection = ++model.selection;
    setError(undefined);
    try {
      const source = await chooseBand();
      if (!model.live || selection !== model.selection) return source.close();
      model.connection?.close();
      model.connection = connectBand(source, () => ({
        plan: { drugClasses: [], doseTimesMs: [] },
        clock: model.clock?.read() ?? { correctedUtcMs: now().getTime(), demoOffsetMs: 0 },
        raw: Boolean(model.capture),
      }), ({ bytes }) => {
        const capture = model.capture;
        if (!capture) return;
        const packet = decodeRecord(bytes);
        if (!packet.ok || (packet.kind !== 'raw' && packet.kind !== 'event' && packet.kind !== 'summary')) return;
        capture.recording.packets.push({ atMs: Math.floor(performance.now() - capture.started), hex: packetHex(bytes) });
        if (capture.recording.packets.length >= recordingPacketLimit) void finish();
      }, (value) => {
        setStatus(value);
        if (value === 'reconnecting' && model.capture) {
          model.pending = model.capture;
          model.capture = undefined;
          setRecording(false);
          setInterrupted(true);
          setError('record-interrupted');
        }
      });
    } catch (problem) {
      if (selection !== model.selection || (problem instanceof DOMException && problem.name === 'NotFoundError')) return;
      setError('error');
    }
  }

  async function save(capture: Capture) {
    const model = current.current;
    if (!capture.recording.packets.length) {
      setError('no-recording');
      model.pending = undefined;
      return;
    }
    setUpload('saving');
    setError(undefined);
    try {
      await bandPost({ operation: 'recording', id: capture.id, recording: capture.recording });
      model.pending = undefined;
      setSaved(capture);
      setUpload('saved');
    } catch {
      setUpload('failed');
      setError('record-error');
    }
  }

  async function finish() {
    const model = current.current;
    const capture = model.capture ?? model.pending;
    if (!capture) return;
    model.capture = undefined;
    model.pending = capture;
    setRecording(false);
    setInterrupted(false);
    await model.connection?.update().catch(() => {});
    await save(capture);
  }

  async function start() {
    const model = current.current;
    setError(undefined);
    setUpload('idle');
    setRecording(true);
    model.capture = {
      id: crypto.randomUUID(), started: performance.now(),
      recording: { format: bandProtocol.version, simulated: false, packets: [] },
    };
    try { await model.connection?.update(); } catch {
      model.capture = undefined;
      setRecording(false);
      setError('error');
    }
  }

  function disconnect() {
    const model = current.current;
    model.selection++;
    model.connection?.close();
    model.connection = undefined;
    setStatus('idle');
  }

  function download(capture: Capture) {
    const url = URL.createObjectURL(new Blob([JSON.stringify(capture.recording)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'reflow-band-' + capture.id + '.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1_000);
  }

  return (
    <div className="space-y-6">
      <h1 className="text-title font-semibold">{copy('recordings')}</h1>
      <section className="divide-y divide-line overflow-hidden rounded-panel border border-line bg-surface">
        <div className="flex items-start gap-3 px-4 py-4">
          <span className={cn('grid size-12 shrink-0 place-items-center rounded-control', recording ? 'bg-red-surface text-red-ink' : statusTone[status])}>
            <Radio size={24} aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1 space-y-1">
            <p className="text-section font-semibold">{copy(status)}</p>
            <p className="text-body text-muted-ink">{copy(allowed === undefined ? 'loading' : allowed ? 'record-description' : 'record-forbidden')}</p>
          </div>
        </div>
        {error && <div className="space-y-3 px-4 py-3">
          <p role="alert" className="text-body text-amber-ink">{copy(error)}</p>
          {allowed === undefined && <Button variant="outline" onClick={() => current.current.clock?.refresh()}>{copy('retry')}</Button>}
        </div>}
        {allowed && <div className="flex flex-wrap items-center gap-2 px-4 py-4">
          {status === 'idle'
            ? <Button className="gap-2" onClick={() => { void pair(); }}><Bluetooth size={20} aria-hidden="true" />{copy('pair')}</Button>
            : <Button variant="outline" disabled={recording} onClick={disconnect}>{copy('disconnect')}</Button>}
          {(recording || (status === 'connected' && !interrupted && upload !== 'failed' && upload !== 'saving')) &&
            <Button role="switch" aria-checked={recording} aria-label={copy('record-start')}
              variant={recording ? 'danger' : 'default'} className="gap-2"
              onClick={() => { void (recording ? finish() : start()); }}>
              {recording ? <Square size={16} aria-hidden="true" className="fill-current" /> : <Circle size={16} aria-hidden="true" className="fill-current" />}
              {copy(recording ? 'record-stop' : 'record-start')}
            </Button>}
          {(interrupted || upload === 'failed') &&
            <Button onClick={() => { void finish(); }}>{copy(upload === 'failed' ? 'record-retry' : 'record-stop')}</Button>}
          {saved && <Button variant="outline" className="gap-2" onClick={() => download(saved)}>
            <Download size={20} aria-hidden="true" />{copy('record-download')}
          </Button>}
        </div>}
        <p className={cn('flex items-center gap-2 px-4 text-ui font-semibold', (recording || upload === 'saving' || upload === 'saved') ? 'py-3' : 'sr-only')} role="status">
          {recording && <span aria-hidden="true" className="size-2 shrink-0 rounded-pill bg-red-strong" />}
          {recording ? copy('recording') : upload === 'saving' || upload === 'saved' ? copy(upload) : ''}
        </p>
      </section>
    </div>
  );
}
