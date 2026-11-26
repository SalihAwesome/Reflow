import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { encodeEvent } from '../lib/band/protocol';
import { decodeTelemetry } from '../lib/band/telemetry';

const firingId = '38000000-0000-4000-8000-000000000001';
const correctedAtDispatch = 1_795_510_800_000;

const script = fileURLToPath(new URL('../../tools/dose-moment-spread.mjs', import.meta.url));

function report(...timestamps: string[]) {
  return spawnSync(process.execPath, [script, ...timestamps], { encoding: 'utf8' });
}

describe('U38 dose moment spread diagnostic', () => {
  it('reports simultaneous starts and accepts the one-second limit', () => {
    const simultaneous = report('2000', '2000');
    expect(simultaneous.status).toBe(0);
    expect(simultaneous.stdout.trim()).toBe('Spread: 0 ms (limit: 1000 ms)');

    const atLimit = report('2000', '3000');
    expect(atLimit.status).toBe(0);
    expect(atLimit.stdout.trim()).toBe('Spread: 1000 ms (limit: 1000 ms)');
  });

  it.each([
    ['3001', '2000', 'phone'],
    ['2000', '3001', 'band'],
  ])('identifies the slower device for starts at %s ms and %s ms', (phone, band, slower) => {
    const result = report(phone, band);
    expect(result.status).toBe(0);
    expect(result.stdout.trim()).toBe(
      'Spread: 1001 ms (limit: 1000 ms)\nSlower device: ' + slower,
    );
  });

  it.each([
    ['2000'],
    ['2000', ''],
    ['2000', '2000.5'],
    ['-2000', '2000'],
    ['2000', '9007199254740992'],
    ['2000', '3000', '4000'],
  ])('rejects an invalid pair (%j)', (...timestamps) => {
    const result = report(...timestamps);
    expect(result.status).toBe(1);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain('Usage:');
  });
});

describe('U38 foreground dose firing', () => {
  type DisplayedNotification = { lang: string; patientId: string; path?: string };

  function worker() {
    const origin = 'https://reflow.test';
    const handlers = new Map<string, (event: object) => void>();
    const bindings = new Map<string, Response>();
    const displayed = new Map<string, DisplayedNotification>();
    const opened: string[] = [];
    let clock = 25;
    let failDisplay = false;
    runInNewContext(readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8'), {
      URL, Response,
      performance: { timeOrigin: 1_000, now: () => clock },
      self: {
        location: { origin },
        addEventListener: (type: string, handler: (event: object) => void) => handlers.set(type, handler),
        clients: {
          matchAll: async () => [],
          openWindow: async (url: string) => { opened.push(url); },
        },
        registration: {
          getNotifications: async ({ tag }: { tag: string } = { tag: '' }) => displayed.has(tag) ? [{}] : [],
          showNotification: async (_title: string, { tag, data }: { tag: string; data: DisplayedNotification }) => {
            if (failDisplay) throw new Error('Display failed');
            displayed.set(tag, data);
            clock += 500;
          },
        },
      },
      caches: { open: async () => ({
        put: async (key: string, response: Response) => bindings.set(key, response),
        match: async (key: string) => bindings.get(key)?.clone(),
      }) },
    });
    async function send(data: object) {
      let work: Promise<unknown> | undefined;
      let result: unknown;
      handlers.get('message')?.({
        data, source: { url: origin }, ports: [{ postMessage: (reply: unknown) => { result = reply; } }],
        waitUntil: (pending: Promise<unknown>) => { work = pending; },
      });
      await work;
      return result;
    }
    const patientId = 'patient-fixture';
    const payload = { title: 'Reminder', body: 'Reminder', tag: firingId, lang: 'en', patientId };
    return {
      bind: () => send({ kind: 'bind-notifications', patientId }),
      fire: () => send({ kind: 'show-dose', payload, timing: { id: firingId, clockOffsetMs: correctedAtDispatch - 1_000 } }),
      async openPush(lang: string, path: string) {
        let work: Promise<unknown> | undefined;
        const waitUntil = (pending: Promise<unknown>) => { work = pending; };
        handlers.get('push')?.({ data: { json: () => ({ ...payload, lang, path }) }, waitUntil });
        await work;
        handlers.get('notificationclick')?.({ notification: { data: displayed.get(payload.tag), close() {} }, waitUntil });
        await work;
        return opened;
      },
      failDisplay: () => { failDisplay = true; },
    };
  }

  it('compares notification dispatch with the band timestamp preserved by the telemetry decoder', async () => {
    const serviceWorker = worker();
    await serviceWorker.bind();
    const shown = await serviceWorker.fire();
    expect(shown).toEqual({ shown: true, timing: { id: firingId, firedAtMs: correctedAtDispatch + 25 } });
    const band = decodeTelemetry('fixture', 'sim:rest', encodeEvent({
      type: 'doseFired', timeMs: correctedAtDispatch + 55, simulated: true, confidenceBps: 10_000,
      tremorShareBps: 0, heartRateBpm: null, skinConductanceResponses: 0, activity: 0,
    }));
    expect(band).toMatchObject({ type: 'doseFired', timeMs: correctedAtDispatch + 55 });
    if (!band) throw new Error('Missing simulated dose event');
    expect(report(String(correctedAtDispatch + 25), String(band.timeMs)).stdout.trim()).toBe(
      'Spread: 30 ms (limit: 1000 ms)',
    );
    expect(await serviceWorker.fire()).toEqual({ shown: true });
  });

  it('does not log a firing when the account is unbound or when presentation fails', async () => {
    const serviceWorker = worker();
    expect(await serviceWorker.fire()).toEqual({ shown: false });
    await serviceWorker.bind();
    serviceWorker.failDisplay();
    expect(await serviceWorker.fire()).toEqual({ shown: false });
  });

  it.each([
    ['en', '/alerts', 'https://reflow.test/alerts'],
    ['ar', '/console/monitor', 'https://reflow.test/ar/console/monitor'],
  ])('opens the %s notification destination %s on tap', async (lang, path, url) => {
    const serviceWorker = worker();
    await serviceWorker.bind();
    expect(await serviceWorker.openPush(lang, path)).toEqual([url]);
  });
});
