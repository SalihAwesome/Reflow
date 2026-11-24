import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import {
  bandProtocol, decodeConfig, decodeRecord, encodeConfig, encodeEvent, encodeRaw, encodeSummary,
} from '../lib/band/protocol';
import { playBandScene, simulateBand } from '../lib/band/sim';

const timeMs = 1_795_510_800_123;
const summary = {
  timeMs, simulated: true, tremorShareBps: 1234, tremorMinutes: 4,
  heartRateBpm: null, skinConductanceResponses: 7, activity: 9, batteryPercent: 87,
};
const event = {
  timeMs: timeMs + 14, simulated: false, type: 'doseFired' as const,
  confidenceBps: 9876, tremorShareBps: 2345, heartRateBpm: 73,
  skinConductanceResponses: 8, activity: 10,
};
const raw = { timeMs, simulated: true, channel: 3, payload: Uint8Array.from([1, 128, 255]) };
const config = {
  correctedUtcMs: timeMs, demoOffsetMs: -123_456_789, activeModes: 0x0149,
  rawStreamEnabled: true,
  doseTimesMs: [timeMs + 1_000, timeMs + 30_000],
  thresholds: [{ id: 7, value: 0.3125 }, { id: 8, value: -2.75 }],
};
const wireVectors = () => ({
  summary: encodeSummary(summary), event: encodeEvent(event), raw: encodeRaw(raw),
  config: encodeConfig(config),
});

describe('U30 wire protocol', () => {
  test('round-trips the summary, event, and raw record', () => {
    const wire = wireVectors();
    expect(decodeRecord(wire.summary)).toEqual({ ok: true, kind: 'summary', value: summary });
    expect(decodeRecord(wire.event)).toEqual({ ok: true, kind: 'event', value: event });
    expect(decodeRecord(wire.raw)).toEqual({ ok: true, kind: 'raw', value: raw });
    expect(decodeRecord(encodeEvent({ ...event, type: 'longBuzz' }))).toEqual({
      ok: true, kind: 'event', value: { ...event, type: 'longBuzz' },
    });
  });

  test('round-trips a config long write while keeping UTC and demo offset separate', () => {
    const wire = encodeConfig(config);
    expect(wire.length).toBeGreaterThan(20);
    expect(decodeConfig(wire)).toEqual({ ok: true, kind: 'config', value: config });
    expect(decodeConfig(encodeConfig({ ...config, doseTimesMs: [], thresholds: [] }))).toEqual({
      ok: true, kind: 'config', value: { ...config, doseTimesMs: [], thresholds: [] },
    });
  });

  test('every wire record fits in 20 bytes and every truncated record returns a typed error', () => {
    const wire = wireVectors();
    const lengths = bandProtocol.records;
    const configLengths = [lengths.configHeader.size, lengths.configDose.size, lengths.configDose.size,
      lengths.configThreshold.size, lengths.configThreshold.size];
    let offset = 0;
    const configRecords = configLengths.map((length) => {
      const record = wire.config.subarray(offset, offset + length);
      offset += length;
      return record;
    });
    expect(offset).toBe(wire.config.length);
    for (const record of [wire.summary, wire.event, wire.raw, ...configRecords]) {
      expect(record.length).toBeLessThanOrEqual(20);
      expect(decodeRecord(record).ok).toBe(true);
      for (let length = 0; length < record.length; length++) {
        expect(decodeRecord(record.subarray(0, length))).toEqual({ ok: false, error: 'short-record' });
      }
    }
    for (let length = 0; length < wire.config.length; length++) {
      expect(decodeConfig(wire.config.subarray(0, length))).toEqual({ ok: false, error: 'short-record' });
    }
  });

  test('rejects malformed records and refuses to decode a reordered or duplicate config', () => {
    const wire = wireVectors();
    expect(decodeRecord(Uint8Array.of(255))).toEqual({ ok: false, error: 'unknown-record' });
    expect(decodeRecord(Uint8Array.of(...wire.summary, 0))).toEqual({ ok: false, error: 'trailing-bytes' });
    const badEvent = wire.event.slice();
    badEvent[8] = 255;
    expect(decodeRecord(badEvent)).toEqual({ ok: false, error: 'invalid-field' });
    const reordered = wire.config.slice();
    reordered[bandProtocol.records.configHeader.size] = bandProtocol.records.configThreshold.id;
    expect(decodeConfig(reordered)).toEqual({ ok: false, error: 'invalid-config' });
    const duplicate = wire.config.slice();
    duplicate[duplicate.length - 5] = config.thresholds[0].id;
    expect(decodeConfig(duplicate)).toEqual({ ok: false, error: 'invalid-config' });
    expect(decodeConfig(Uint8Array.of(...wire.config, 0))).toEqual({ ok: false, error: 'trailing-bytes' });
    expect(() => encodeSummary({ ...summary, batteryPercent: 101 })).toThrow(RangeError);
    expect(() => encodeConfig({ ...config, thresholds: [{ id: 1, value: Infinity }] })).toThrow(RangeError);
  });

  test('matches the TypeScript wire vectors consumed by the native test', () => {
    const vectors = readFileSync(new URL('../../firmware/test/test_band_protocol/ts_vectors.h', import.meta.url), 'utf8');
    for (const [name, bytes] of Object.entries(wireVectors())) {
      const data = Array.from(bytes, (byte) => '0x' + byte.toString(16).padStart(2, '0')).join(', ');
      expect(vectors).toContain(`constexpr uint8_t ${name}[] = {${data}};`);
    }
  });

  test('keeps the native record layouts in sync with the shared schema', () => {
    const generator = fileURLToPath(new URL('../../tools/generate-band-protocol.mjs', import.meta.url));
    expect(() => execFileSync(process.execPath, [generator, '--check'])).not.toThrow();
  });
});

test('the five simulator scenes emit wire records marked simulated', () => {
  const scenes = ['rest', 'lowSugarWarning', 'fall', 'threeTaps', 'wearingOff'] as const;
  const decoded = scenes.map((scene) => simulateBand(scene, timeMs).map(({ bytes }) => {
    const record = decodeRecord(bytes);
    if (!record.ok || (record.kind !== 'summary' && record.kind !== 'event')) {
      throw new Error('Expected telemetry from the simulator');
    }
    expect(record.value.simulated).toBe(true);
    return record;
  }));
  expect(decoded[0].map(({ kind }) => kind)).toEqual(Array(5).fill('summary'));
  expect(decoded[0].map(({ value }) => value.timeMs)).toEqual(
    Array.from({ length: 5 }, (_, index) => timeMs + 60_000 * (index + 1)),
  );
  const eventTypes = decoded.map((records) =>
    records.flatMap((record) => record.kind === 'event' ? [record.value.type] : []));
  expect(eventTypes).toEqual([[], ['lowSugarWarning', 'longBuzz'], ['fall'], ['sos'], ['wearingOff']]);
  const trend = decoded[4].flatMap((record) =>
    record.kind === 'summary' ? [record.value.tremorShareBps] : []);
  expect(trend).toHaveLength(5);
  expect(trend.every((share, index) => index === 0 || share > trend[index - 1])).toBe(true);
});

test('plays packets at their scripted times with a caller-supplied clock', async () => {
  let elapsedMs = 0;
  const played = [];
  for await (const packet of playBandScene('lowSugarWarning', timeMs, async (delayMs) => {
    elapsedMs += delayMs;
  })) {
    expect(elapsedMs).toBe(packet.afterMs);
    played.push(packet);
  }
  expect(played).toEqual(simulateBand('lowSugarWarning', timeMs));
});
