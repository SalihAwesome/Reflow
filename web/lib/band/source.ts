import { bandProtocol, decodeRecord } from './protocol';
import { packetBytes, packetHex } from './telemetry';
import { simulateBand, type BandScene } from './sim';

export type BandPacket = { bytes: Uint8Array };
export type BandSource = {
  key: string;
  simulated: boolean;
  connect: (listen: (packet: BandPacket) => void, disconnected: () => void) => Promise<void>;
  writeConfig: (bytes: Uint8Array) => Promise<void>;
  close: () => void;
};

type Characteristic = EventTarget & {
  value?: DataView;
  startNotifications(): Promise<unknown>;
  writeValueWithResponse(value: ArrayBuffer): Promise<void>;
};
type Service = { getCharacteristic(uuid: string): Promise<Characteristic> };
type Gatt = { connect(): Promise<Gatt>; getPrimaryService(uuid: string): Promise<Service>; disconnect(): void };
type Device = EventTarget & { id: string; gatt?: Gatt };
type Bluetooth = { requestDevice(options: { filters: { services: string[] }[] }): Promise<Device> };

export function webBluetooth() {
  return (navigator as Navigator & { bluetooth?: Bluetooth }).bluetooth;
}

export async function chooseBand(): Promise<BandSource> {
  const bluetooth = webBluetooth();
  if (!bluetooth) throw new Error('Web Bluetooth is unavailable');
  const device = await bluetooth.requestDevice({ filters: [{ services: [bandProtocol.serviceUuid] }] });
  const gatt = device.gatt;
  if (!gatt) throw new Error('The selected device has no GATT server');
  let config: Characteristic | undefined;
  let generation = 0;
  let cleanups: (() => void)[] = [];

  function detach() {
    config = undefined;
    for (const cleanup of cleanups) cleanup();
    cleanups = [];
  }

  return {
    key: 'ble:' + device.id,
    simulated: false,
    async connect(listen, disconnected) {
      const attempt = ++generation;
      detach();
      const reset = () => {
        generation++;
        detach();
        disconnected();
      };
      device.addEventListener('gattserverdisconnected', reset);
      cleanups.push(() => device.removeEventListener('gattserverdisconnected', reset));
      try {
        const server = await gatt.connect();
        const service = await server.getPrimaryService(bandProtocol.serviceUuid);
        const characteristics = bandProtocol.characteristics;
        for (const kind of ['summary', 'event', 'raw'] as const) {
          const characteristic = await service.getCharacteristic(characteristics[kind].uuid);
          if (generation !== attempt) throw new Error('Band connection changed');
          const receive = () => {
            const view = characteristic.value;
            if (view && generation === attempt) {
              listen({ bytes: Uint8Array.from(new Uint8Array(view.buffer, view.byteOffset, view.byteLength)) });
            }
          };
          characteristic.addEventListener('characteristicvaluechanged', receive);
          cleanups.push(() => characteristic.removeEventListener('characteristicvaluechanged', receive));
          await characteristic.startNotifications();
        }
        const characteristic = await service.getCharacteristic(characteristics.config.uuid);
        if (generation !== attempt) throw new Error('Band connection changed');
        config = characteristic;
      } catch (error) {
        if (generation === attempt) {
          detach();
          gatt.disconnect();
        }
        throw error;
      }
    },
    async writeConfig(bytes) {
      if (!config) throw new Error('Band is disconnected');
      await config.writeValueWithResponse(Uint8Array.from(bytes).buffer);
    },
    close() {
      generation++;
      detach();
      gatt.disconnect();
    },
  };
}

export type Recording = { format: number; simulated: boolean; packets: { atMs: number; hex: string }[] };
export const recordingPacketLimit = 20_000;
export const recordingFileLimit = 2_000_000;

export function readRecording(input: unknown): Recording {
  if (!input || typeof input !== 'object' || !('format' in input) || input.format !== bandProtocol.version ||
    !('simulated' in input) || typeof input.simulated !== 'boolean' || !('packets' in input) ||
    !Array.isArray(input.packets) || !input.packets.length || input.packets.length > recordingPacketLimit) {
    throw new Error('Invalid band recording');
  }

  let previous = 0;
  let simulated = input.simulated;
  const packets = input.packets.map((entry: { atMs?: number; hex?: string } | null) => {
    if (!entry || typeof entry.atMs !== 'number' || !Number.isSafeInteger(entry.atMs) ||
      entry.atMs < previous || typeof entry.hex !== 'string') throw new Error('Invalid recording packet');
    previous = entry.atMs;
    const bytes = packetBytes(entry.hex);
    const record = bytes && decodeRecord(bytes);
    if (!bytes || !record?.ok || (record.kind !== 'raw' && record.kind !== 'event' && record.kind !== 'summary')) {
      throw new Error('Invalid recording packet');
    }
    simulated ||= record.value.simulated;
    return { atMs: entry.atMs, hex: packetHex(bytes) };
  });
  return { format: bandProtocol.version, simulated, packets };
}

function playbackSource(key: string, packets: readonly { atMs: number; bytes: Uint8Array }[], speed: number): BandSource {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return {
    key, simulated: true,
    async connect(listen) {
      clearTimeout(timer);
      let index = 0;
      const started = performance.now();
      function next() {
        const packet = packets[index];
        if (!packet) return;
        const wait = packet.atMs / speed - (performance.now() - started);
        if (wait > 0) {
          timer = setTimeout(next, wait);
          return;
        }
        index++;
        listen({ bytes: packet.bytes });
        timer = setTimeout(next, 0);
      }
      timer = setTimeout(next, 0);
    },
    async writeConfig() {},
    close() { clearTimeout(timer); },
  };
}

export function simulatedSource(scene: BandScene, start: number) {
  const packets = simulateBand(scene, start).map(({ afterMs, bytes }) => ({ atMs: afterMs, bytes }));
  return playbackSource('sim:' + scene, packets, 60);
}

export function recordingSource(recording: Recording) {
  const packets = recording.packets.flatMap(({ atMs, hex }) => {
    const bytes = packetBytes(hex);
    if (!bytes || !decodeRecord(bytes).ok) return [];
    return [{ atMs, bytes }];
  });
  return playbackSource('replay', packets, 60);
}
