import { expect, test } from 'vitest';
import { bandProtocol, decodeRecord, encodeEvent } from '../lib/band/protocol';

test('U32 sleep onset and wake have distinct event codes and timestamps', () => {
  const features = {
    simulated: true,
    confidenceBps: 7500,
    tremorShareBps: 0,
    heartRateBpm: 62,
    skinConductanceResponses: 1,
    activity: 0,
  };
  const sleep = { ...features, type: 'sleep' as const, timeMs: 1_000 };
  const wake = { ...features, type: 'wake' as const, timeMs: 2_000 };
  const typeOffset = bandProtocol.records.event.offsets.type;
  const sleepBytes = encodeEvent(sleep);
  const wakeBytes = encodeEvent(wake);
  expect(sleepBytes[typeOffset]).not.toBe(wakeBytes[typeOffset]);
  expect(decodeRecord(sleepBytes)).toEqual({ ok: true, kind: 'event', value: sleep });
  expect(decodeRecord(wakeBytes)).toEqual({ ok: true, kind: 'event', value: wake });
});
