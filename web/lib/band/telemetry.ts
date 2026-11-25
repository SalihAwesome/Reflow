import { bandProtocol, decodeRecord, type BandEventRecord, type BandSummaryRecord } from './protocol';

type Identified = { id: string };
export type Summary = BandSummaryRecord & Identified & { kind: 'summary' };
export type BandAlertEvent = BandEventRecord & Identified & { kind: 'event' };
export type Telemetry = Summary | BandAlertEvent;

export function packetHex(bytes: Uint8Array) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function packetBytes(hex: string) {
  if (!/^(?:[0-9a-f]{2}){1,20}$/.test(hex)) return null;
  return Uint8Array.from(hex.match(/../g) ?? [], (byte) => Number.parseInt(byte, 16));
}

export function decodeTelemetry(owner: string, source: string, bytes: Uint8Array): Telemetry | null {
  const record = decodeRecord(bytes);
  if (!record.ok || (record.kind !== 'summary' && record.kind !== 'event')) return null;
  const id = [owner, source, packetHex(bytes)].join(':');
  const simulated = record.value.simulated || !source.startsWith('ble:');
  if (record.kind === 'summary') return { ...record.value, simulated, id, kind: 'summary' };
  return { ...record.value, simulated, id, kind: 'event' };
}

export const basisPoints = bandProtocol.basisPointsMax;
