import schema from '../../generated/shared/band-protocol.json' with { type: 'json' };
import type { BandEvent } from '../contracts/model';

export const bandProtocol = schema;
const records = schema.records;
type RecordKind = keyof typeof records;
type EventType = BandEvent['type'] | 'wake';
const eventCodes: Record<EventType, number> = schema.eventTypes;
const eventTypes = new Map(Object.entries(eventCodes).map(([type, code]) => [code, type as EventType]));
const recordKinds = new Map(Object.entries(records).map(([kind, record]) => [record.id, kind as RecordKind]));
const modeMask = Object.values(schema.modes).reduce((mask, mode) => mask | mode, 0);
const rawChannels = new Set(Object.values(schema.rawChannels));
const lowWord = 2 ** 32;
const uint48Max = 2 ** 48 - 1;
const int48Limit = 2 ** 47;
const rawPayloadBytes = records.raw.size - records.raw.offsets.payload;

type Telemetry = { timeMs: number; simulated: boolean };
type Features = {
  tremorShareBps: number;
  heartRateBpm: number | null;
  skinConductanceResponses: number;
  activity: number;
};
export type BandSummaryRecord = Telemetry & Features & { tremorMinutes: number; batteryPercent: number };
export type BandEventRecord = Telemetry & Features & { type: EventType; confidenceBps: number };
export type BandRawRecord = Telemetry & { channel: number; payload: Uint8Array };
type ConfigFields = { correctedUtcMs: number; demoOffsetMs: number; activeModes: number; rawStreamEnabled: boolean };
type ConfigHeader = ConfigFields & { doseCount: number; thresholdCount: number };
type Threshold = { id: number; value: number };
export type BandConfig = ConfigFields & { doseTimesMs: readonly number[]; thresholds: readonly Threshold[] };

type RecordValues = {
  summary: BandSummaryRecord;
  event: BandEventRecord;
  raw: BandRawRecord;
  configHeader: ConfigHeader;
  configDose: number;
  configThreshold: Threshold;
};
type Success<K extends string, V> = { ok: true; kind: K; value: V };
type WireError = 'short-record' | 'unknown-record' | 'trailing-bytes' | 'invalid-field' | 'invalid-config';
type Failure = { ok: false; error: WireError };
export type BandRecordResult = Failure | {
  [K in RecordKind]: Success<K, RecordValues[K]>;
}[RecordKind];
export type BandConfigResult = Failure | Success<'config', BandConfig>;
const failure = (error: WireError): Failure => ({ ok: false, error });

function integer(value: number, min: number, max: number): number {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new RangeError(`Band field ${value} is outside ${min}–${max}`);
  }
  return value;
}

function view(bytes: Uint8Array) {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

function recordBytes(kind: RecordKind) {
  const { id, size } = records[kind];
  const bytes = new Uint8Array(size);
  bytes[0] = id;
  return bytes;
}

function readTime(data: DataView, offset: number) {
  return data.getUint32(offset, true) + lowWord * data.getUint16(offset + 4, true);
}

function writeTime(data: DataView, offset: number, timeMs: number) {
  integer(timeMs, 0, uint48Max);
  data.setUint32(offset, timeMs % lowWord, true);
  data.setUint16(offset + 4, Math.floor(timeMs / lowWord), true);
}

type FeatureOffsets = typeof records.summary.offsets | typeof records.event.offsets;

function readFeatures(data: DataView, offsets: FeatureOffsets): Features {
  const heartRateBpm = data.getUint16(offsets.heartRateBpm, true);
  return {
    tremorShareBps: data.getUint16(offsets.tremorShareBps, true),
    heartRateBpm: heartRateBpm === schema.heartRateMissing ? null : heartRateBpm,
    skinConductanceResponses: data.getUint16(offsets.skinConductanceResponses, true),
    activity: data.getUint16(offsets.activity, true),
  };
}

function writeFeatures(data: DataView, offsets: FeatureOffsets, value: Features) {
  data.setUint16(offsets.tremorShareBps, integer(value.tremorShareBps, 0, schema.basisPointsMax), true);
  const heartRateBpm = value.heartRateBpm === null ? schema.heartRateMissing : integer(value.heartRateBpm, 1, 65535);
  data.setUint16(offsets.heartRateBpm, heartRateBpm, true);
  data.setUint16(offsets.skinConductanceResponses, integer(value.skinConductanceResponses, 0, 65535), true);
  data.setUint16(offsets.activity, integer(value.activity, 0, 65535), true);
}

function readTelemetry(data: DataView, offsets: { flags: number; timeMs: number }): Telemetry | null {
  const flags = data.getUint8(offsets.flags);
  if (flags & ~schema.simulatedFlag) return null;
  return { timeMs: readTime(data, offsets.timeMs), simulated: Boolean(flags & schema.simulatedFlag) };
}

function writeTelemetry(data: DataView, offsets: { flags: number; timeMs: number }, value: Telemetry) {
  data.setUint8(offsets.flags, value.simulated ? schema.simulatedFlag : 0);
  writeTime(data, offsets.timeMs, value.timeMs);
}

export function encodeSummary(value: BandSummaryRecord): Uint8Array {
  const bytes = recordBytes('summary');
  const data = view(bytes);
  const { offsets } = records.summary;
  writeTelemetry(data, offsets, value);
  writeFeatures(data, offsets, value);
  data.setUint16(offsets.tremorMinutes, integer(value.tremorMinutes, 0, 65535), true);
  data.setUint8(offsets.batteryPercent, integer(value.batteryPercent, 0, schema.batteryPercentMax));
  return bytes;
}

export function encodeEvent(value: BandEventRecord): Uint8Array {
  const bytes = recordBytes('event');
  const data = view(bytes);
  const { offsets } = records.event;
  const code = eventCodes[value.type];
  if (!eventTypes.has(code)) throw new RangeError('Unknown band event type');
  writeTelemetry(data, offsets, value);
  writeFeatures(data, offsets, value);
  data.setUint8(offsets.type, code);
  data.setUint16(offsets.confidenceBps, integer(value.confidenceBps, 0, schema.basisPointsMax), true);
  return bytes;
}

export function encodeRaw(value: BandRawRecord): Uint8Array {
  const bytes = recordBytes('raw');
  const { offsets } = records.raw;
  const length = integer(value.payload.length, 1, rawPayloadBytes);
  if (!rawChannels.has(value.channel)) throw new RangeError('Unknown raw band channel');
  writeTelemetry(view(bytes), offsets, value);
  bytes[offsets.channel] = value.channel;
  bytes[offsets.length] = length;
  bytes.set(value.payload, offsets.payload);
  return bytes;
}

export function decodeRecord(bytes: Uint8Array): BandRecordResult {
  if (bytes.length === 0) return failure('short-record');
  const kind = recordKinds.get(bytes[0]);
  if (!kind) return failure('unknown-record');
  if (bytes.length < records[kind].size) return failure('short-record');
  if (bytes.length > records[kind].size) return failure('trailing-bytes');
  const data = view(bytes);
  switch (kind) {
    case 'summary': {
      const { offsets } = records.summary;
      const telemetry = readTelemetry(data, offsets);
      const features = readFeatures(data, offsets);
      const batteryPercent = data.getUint8(offsets.batteryPercent);
      if (!telemetry || features.tremorShareBps > schema.basisPointsMax || batteryPercent > schema.batteryPercentMax) {
        return failure('invalid-field');
      }
      const tremorMinutes = data.getUint16(offsets.tremorMinutes, true);
      return { ok: true, kind, value: { ...telemetry, ...features, tremorMinutes, batteryPercent } };
    }
    case 'event': {
      const { offsets } = records.event;
      const telemetry = readTelemetry(data, offsets);
      const features = readFeatures(data, offsets);
      const type = eventTypes.get(data.getUint8(offsets.type));
      const confidenceBps = data.getUint16(offsets.confidenceBps, true);
      if (!telemetry || !type || confidenceBps > schema.basisPointsMax || features.tremorShareBps > schema.basisPointsMax) {
        return failure('invalid-field');
      }
      return { ok: true, kind, value: { ...telemetry, ...features, type, confidenceBps } };
    }
    case 'raw': {
      const { offsets } = records.raw;
      const telemetry = readTelemetry(data, offsets);
      const channel = data.getUint8(offsets.channel);
      const length = data.getUint8(offsets.length);
      const end = offsets.payload + length;
      if (!telemetry || !rawChannels.has(channel) || length === 0 || length > rawPayloadBytes ||
          bytes.subarray(end).some((byte) => byte !== 0)) {
        return failure('invalid-field');
      }
      return { ok: true, kind, value: { ...telemetry, channel, payload: bytes.slice(offsets.payload, end) } };
    }
    case 'configHeader': {
      const { offsets } = records.configHeader;
      const flags = data.getUint8(offsets.flags);
      const activeModes = data.getUint16(offsets.activeModes, true);
      const doseCount = data.getUint8(offsets.doseCount);
      const thresholdCount = data.getUint8(offsets.thresholdCount);
      if ((flags & ~schema.rawEnabledFlag) || (activeModes & ~modeMask) ||
          doseCount + thresholdCount > schema.maxConfigItems) return failure('invalid-config');
      const correctedUtcMs = readTime(data, offsets.correctedUtcMs);
      const offsetWord = readTime(data, offsets.demoOffsetMs);
      const demoOffsetMs = offsetWord >= int48Limit ? offsetWord - (uint48Max + 1) : offsetWord;
      const rawStreamEnabled = Boolean(flags & schema.rawEnabledFlag);
      return { ok: true, kind, value: { correctedUtcMs, demoOffsetMs, activeModes, rawStreamEnabled, doseCount, thresholdCount } };
    }
    case 'configDose':
      return { ok: true, kind, value: readTime(data, records.configDose.offsets.timeMs) };
    case 'configThreshold': {
      const { offsets } = records.configThreshold;
      const id = data.getUint8(offsets.key);
      const value = data.getFloat32(offsets.value, true);
      if (id === 0 || !Number.isFinite(value)) return failure('invalid-field');
      return { ok: true, kind, value: { id, value } };
    }
  }
}

export function encodeConfig(config: BandConfig): Uint8Array {
  const { configHeader: header, configDose: dose, configThreshold: threshold } = records;
  const doseCount = config.doseTimesMs.length;
  const thresholdCount = config.thresholds.length;
  integer(doseCount + thresholdCount, 0, schema.maxConfigItems);
  const bytes = new Uint8Array(header.size + dose.size * doseCount + threshold.size * thresholdCount);
  const data = view(bytes);
  const offset = header.offsets;
  const activeModes = integer(config.activeModes, 0, 65535);
  if (activeModes & ~modeMask) throw new RangeError('Unknown band mode bits');
  integer(config.demoOffsetMs, -int48Limit, int48Limit - 1);
  bytes[0] = header.id;
  bytes[offset.flags] = config.rawStreamEnabled ? schema.rawEnabledFlag : 0;
  writeTime(data, offset.correctedUtcMs, config.correctedUtcMs);
  writeTime(data, offset.demoOffsetMs, config.demoOffsetMs < 0 ? config.demoOffsetMs + uint48Max + 1 : config.demoOffsetMs);
  data.setUint16(offset.activeModes, activeModes, true);
  bytes[offset.doseCount] = doseCount;
  bytes[offset.thresholdCount] = thresholdCount;

  let cursor = header.size;
  for (const timeMs of config.doseTimesMs) {
    bytes[cursor] = dose.id;
    writeTime(data, cursor + dose.offsets.timeMs, timeMs);
    cursor += dose.size;
  }
  const keys = new Set<number>();
  for (const { id, value } of config.thresholds) {
    integer(id, 1, 255);
    if (keys.has(id) || !Number.isFinite(Math.fround(value))) throw new RangeError('Invalid band threshold');
    keys.add(id);
    bytes[cursor] = threshold.id;
    bytes[cursor + threshold.offsets.key] = id;
    data.setFloat32(cursor + threshold.offsets.value, value, true);
    cursor += threshold.size;
  }
  return bytes;
}

export function decodeConfig(bytes: Uint8Array): BandConfigResult {
  const { configHeader: header, configDose: dose, configThreshold: threshold } = records;
  if (bytes.length < header.size) return failure('short-record');
  if (bytes[0] !== header.id) return failure('invalid-config');
  const result = decodeRecord(bytes.subarray(0, header.size));
  if (!result.ok) return result;
  if (result.kind !== 'configHeader') return failure('invalid-config');
  const { doseCount, thresholdCount, ...config } = result.value;
  const size = header.size + dose.size * doseCount + threshold.size * thresholdCount;
  if (bytes.length < size) return failure('short-record');
  if (bytes.length > size) return failure('trailing-bytes');

  let cursor = header.size;
  const doseTimesMs: number[] = [];
  const thresholds: Threshold[] = [];
  const keys = new Set<number>();
  for (let index = 0; index < doseCount; index++) {
    if (bytes[cursor] !== dose.id) return failure('invalid-config');
    const record = decodeRecord(bytes.subarray(cursor, cursor + dose.size));
    if (!record.ok) return record;
    if (record.kind !== 'configDose') return failure('invalid-config');
    doseTimesMs.push(record.value);
    cursor += dose.size;
  }
  for (let index = 0; index < thresholdCount; index++) {
    if (bytes[cursor] !== threshold.id) return failure('invalid-config');
    const record = decodeRecord(bytes.subarray(cursor, cursor + threshold.size));
    if (!record.ok) return record;
    if (record.kind !== 'configThreshold' || keys.has(record.value.id)) return failure('invalid-config');
    keys.add(record.value.id);
    thresholds.push(record.value);
    cursor += threshold.size;
  }
  return { ok: true, kind: 'config', value: { ...config, doseTimesMs, thresholds } };
}
