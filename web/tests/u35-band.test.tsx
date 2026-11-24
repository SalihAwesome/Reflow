// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { BandAlerts } from '../components/band/alerts';
import { connectBand } from '../lib/band/connection';
import { buildBandConfig, createBandLink } from '../lib/band/link';
import { decodeConfig, bandProtocol } from '../lib/band/protocol';
import { decodeTelemetry } from '../lib/band/telemetry';
import { simulateBand } from '../lib/band/sim';
import { chooseBand } from '../lib/band/source';
import { scheduledDay } from '../lib/band/schedule';

const start = Date.UTC(2030, 0, 1);
const plan = { drugClasses: ['levodopa', 'basalInsulin'], doseTimesMs: [start + 60_000] };

test('config enables the modes for both levodopa and insulin', () => {
  const config = buildBandConfig(plan, { correctedUtcMs: start, demoOffsetMs: 0 });
  const { lowSugarWarning, wearingOff } = bandProtocol.modes;
  expect(config.activeModes & lowSugarWarning).toBe(lowSugarWarning);
  expect(config.activeModes & wearingOff).toBe(wearingOff);
  expect(config.doseTimesMs).toEqual(plan.doseTimesMs);
});

test('an offset change and a reconnect each write a new config to the held source', async () => {
  const writeConfig = vi.fn<(bytes: Uint8Array) => Promise<void>>().mockResolvedValue(undefined);
  const link = createBandLink(writeConfig);
  await link.update(plan, { correctedUtcMs: start, demoOffsetMs: 0 });
  await link.update(plan, { correctedUtcMs: start + 1_000, demoOffsetMs: 0 });
  await link.update(plan, { correctedUtcMs: start + 1_000, demoOffsetMs: 2_000 });
  await link.reconnect();
  expect(writeConfig).toHaveBeenCalledTimes(3);
  expect(decodeConfig(writeConfig.mock.calls[1][0])).toMatchObject({
    ok: true, value: { correctedUtcMs: start + 1_000, demoOffsetMs: 2_000 },
  });
  expect(writeConfig.mock.calls[2][0]).toEqual(writeConfig.mock.calls[1][0]);
});

test('five simulated minutes produce five stable summary IDs across a resend', () => {
  const packets = simulateBand('rest', start);
  expect(packets).toHaveLength(5);
  const summaries = [...packets, ...simulateBand('rest', start)].map(({ bytes }) =>
    decodeTelemetry('patient', 'sim:rest', bytes));
  expect(summaries.every((summary) => summary?.kind === 'summary' && summary.simulated)).toBe(true);
  expect(new Set(summaries.map((summary) => summary?.id)).size).toBe(5);
});

test('the service-filtered chooser is called once while the held device reconnects', async () => {
  vi.useFakeTimers();
  const characteristic = Object.assign(new EventTarget(), {
    startNotifications: vi.fn().mockResolvedValue(undefined),
    writeValueWithResponse: vi.fn().mockResolvedValue(undefined),
  });
  const gatt = {
    connect: vi.fn(), disconnect: vi.fn(),
    getPrimaryService: vi.fn().mockResolvedValue({ getCharacteristic: vi.fn().mockResolvedValue(characteristic) }),
  };
  gatt.connect.mockResolvedValue(gatt);
  const device = Object.assign(new EventTarget(), { id: 'test-band', gatt });
  const requestDevice = vi.fn().mockResolvedValue(device);
  vi.stubGlobal('navigator', { bluetooth: { requestDevice } });

  const source = await chooseBand();
  const connection = connectBand(source, () => ({
    clock: { correctedUtcMs: start, demoOffsetMs: 0 }, plan, raw: false,
  }), vi.fn(), vi.fn());
  try {
    await vi.advanceTimersByTimeAsync(0);
    device.dispatchEvent(new Event('gattserverdisconnected'));
    await vi.advanceTimersByTimeAsync(1_000);
    expect(requestDevice).toHaveBeenCalledExactlyOnceWith({ filters: [{ services: [bandProtocol.serviceUuid] }] });
    expect(gatt.connect).toHaveBeenCalledTimes(2);
    expect(characteristic.writeValueWithResponse).toHaveBeenCalledTimes(2);
  } finally {
    connection.close();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  }
});

test('the low-sugar scene shows the check-your-glucose next step without a glucose value', () => {
  const items = simulateBand('lowSugarWarning', start).flatMap(({ bytes }) => {
    const telemetry = decodeTelemetry('patient', 'sim:lowSugarWarning', bytes);
    return telemetry?.kind === 'event' ? [telemetry] : [];
  });
  const acknowledge = vi.fn();
  render(<BandAlerts lang="en" events={items} acknowledged={[]} acknowledge={acknowledge} />);
  expect(screen.getByText('Check your glucose with your own meter.')).toBeTruthy();
  expect(screen.queryByText(/mg\/dL|mmol\/L/i)).toBeNull();
  expect(items.every((item) => !('glucose' in item))).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Acknowledge' }));
  expect(acknowledge).toHaveBeenCalledWith(items[0].id);
});

test('a day groups readings by the Qatar calendar date', () => {
  expect(scheduledDay(Date.UTC(2030, 0, 1, 21))).toBe('2030-01-02');
});
