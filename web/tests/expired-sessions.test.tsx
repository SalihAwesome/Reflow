// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import * as band from '../app/api/band/route';
import * as clock from '../app/api/clock/route';
import * as photo from '../app/api/console/photo/route';
import * as monitor from '../app/api/monitor/route';
import * as notifications from '../app/api/notifications/route';
import * as scan from '../app/api/scan-medicines/route';
import { BandPatient } from '../components/band/patient';
import { bandProtocol, encodeEvent } from '../lib/band/protocol';
import { packetHex } from '../lib/band/telemetry';

const { request, service, session } = vi.hoisted(() => ({
  request: vi.fn(), service: vi.fn(), session: { token: 'fake-session' as string | undefined },
}));
vi.mock('server-only', () => ({}));
vi.mock('../lib/supabase/session', () => ({
  readSupabaseAccessToken: async () => session.token, requestSupabase: request, requestSupabaseAsService: service,
  supabaseConfiguration: () => ({ endpoint: 'https://db.test', publicKey: 'sb_publishable_test' }),
}));

const site = 'https://reflow.test';
const id = '00000000-0000-4000-8000-000000000001';
const expired = () => new Response(null, { status: 401 });
const send = (path: string, body: BodyInit | object, method = 'POST', headers: Record<string, string> = {}) => new Request(site + path, {
  method, body: body instanceof FormData || typeof body === 'string' ? body : JSON.stringify(body),
  headers: { origin: site, ...(body instanceof FormData ? {} : { 'content-type': 'application/json' }), ...headers },
});
const sos = () => packetHex(encodeEvent({
  type: 'sos', timeMs: Date.UTC(2027, 1, 10, 9), simulated: false, confidenceBps: 9500, tremorShareBps: 0,
  heartRateBpm: null, skinConductanceResponses: 0, activity: 0,
}));
const relay = () => send('/api/band', { operation: 'relay', versionId: id, source: 'replay', hex: sos() });

beforeEach(() => {
  session.token = 'fake-session';
  request.mockReset().mockImplementation(async () => expired());
  service.mockReset();
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

test('the band route asks for a sign-in, and refuses only what the database refuses', async () => {
  const state = () => band.GET(new Request(site + '/api/band?day=2027-02-10'));
  expect((await state()).status).toBe(401);
  expect((await band.POST(relay())).status).toBe(401);
  expect((await band.POST(send('/api/band', { operation: 'acknowledge', id }))).status).toBe(401);
  expect((await band.POST(send('/api/band', { operation: 'wearing-off', day: '2027-02-10' }))).status).toBe(401);
  request.mockImplementation(async () => new Response(null, { status: 403 }));
  expect((await band.POST(relay())).status).toBe(403);
  session.token = undefined;
  expect((await state()).status).toBe(401);
  expect((await band.POST(relay())).status).toBe(401);
});

test('a recording waits for a sign-in when its account check says the token expired', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 403 })));
  const recording = { format: bandProtocol.version, simulated: false, packets: [{ atMs: 0, hex: sos() }] };
  expect((await band.POST(send('/api/band', { operation: 'recording', id, recording }))).status).toBe(401);
});

test('the band page keeps a packet through an ended session and sends it after the next sign-in', async () => {
  let signedIn = true;
  let delivered = false;
  const plan = { fake: true, canRecord: false, plan: { id, city: 'Doha', lines: [] }, summaries: [], events: [], acknowledged: [] };
  const sent: number[] = [];
  const reads: number[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (url === '/api/clock') return Response.json({ serverTimeMs: Date.UTC(2027, 1, 10, 9), offsetMs: 0, realtime: null });
    if (init?.method === 'POST') {
      const status = !signedIn || !sent.length ? 401 : 200;
      signedIn = status === 200;
      sent.push(status);
      delivered = status === 200;
      return status === 200 ? Response.json({ id }) : expired();
    }
    reads.push(signedIn ? 200 : 401);
    return signedIn ? Response.json(plan) : expired();
  }));
  vi.stubGlobal('navigator', { bluetooth: {}, onLine: true });
  render(<BandPatient lang="en" />);
  const file = new File([], 'sos.json');
  file.text = async () => JSON.stringify({ format: bandProtocol.version, simulated: false, packets: [{ atMs: 0, hex: sos() }] });
  await waitFor(() => expect(reads).toEqual([200]));
  const input = await waitFor(() => { const found = document.querySelector('input[type=file]'); expect(found).not.toBeNull(); return found!; });
  fireEvent.change(input, { target: { files: [file] } });
  await waitFor(() => expect(sent).toEqual([401]));
  fireEvent(window, new Event('focus'));
  await waitFor(() => expect(reads.at(-1)).toBe(401));
  signedIn = true;
  fireEvent(window, new Event('online'));
  await waitFor(() => expect(delivered).toBe(true));
  expect(sent).toEqual([401, 200]);
});

test('the scan route tells a missing session from a refusal and from a bad list', async () => {
  const form = new FormData();
  form.set('selections', '{');
  const put = (headers?: Record<string, string>) => scan.PUT(send('/api/scan-medicines', form, 'PUT', headers));
  expect((await put({ origin: 'https://other.test' })).status).toBe(403);
  expect((await put({ 'sec-fetch-site': 'cross-site' })).status).toBe(403);
  expect((await put()).status).toBe(401);
  expect((await scan.POST(send('/api/scan-medicines', form))).status).toBe(401);
  request.mockImplementation(async (path: string) => Response.json(path.endsWith('clock_account') ? { role: 'pharmacist', demo: null } : null));
  expect((await put()).status).toBe(403);
  request.mockImplementation(async () => Response.json({
    accountId: id, patient: { id, sex: 'female', city: 'Doha', language: 'en', ageYears: 62, weightKg: 71, pharmacyId: id },
    pharmacies: [{ id, name: 'Demo' }], consent: true, keepPhotos: false, photoConsentId: null, fake: true,
  }));
  expect((await put({ 'sec-fetch-site': 'same-origin' })).status).toBe(400);
});

test('the other routes a client renews for answer 401 too', async () => {
  expect((await clock.POST(send('/api/clock', { kind: 'reset' }))).status).toBe(401);
  expect((await monitor.POST(send('/api/monitor', { kind: 'ack', id }))).status).toBe(401);
  const shown = { kind: 'shown', version: id, tag: id };
  expect((await notifications.POST(send('/api/notifications', shown))).status).toBe(401);
  expect((await photo.GET(new Request(site + '/api/console/photo?case=' + id + '&medicine=' + id))).status).toBe(401);
});
