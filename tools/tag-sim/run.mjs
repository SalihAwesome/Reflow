import { createInterface } from 'node:readline';
import { createTagSimulator, pollIntervalMs } from './simulator.mjs';

const { REFLOW_TAG_ORIGIN, REFLOW_TAG_ID, REFLOW_TAG_TOKEN } = process.env;
if (!REFLOW_TAG_ORIGIN || !REFLOW_TAG_ID || !REFLOW_TAG_TOKEN) {
  throw new Error('Set REFLOW_TAG_ORIGIN, REFLOW_TAG_ID, and REFLOW_TAG_TOKEN');
}
const origin = new URL(REFLOW_TAG_ORIGIN);
if (origin.protocol !== 'https:' && !(origin.protocol === 'http:' && origin.hostname === '127.0.0.1')) {
  throw new Error('Use HTTPS for a hosted tag service');
}
const simulator = createTagSimulator(origin, REFLOW_TAG_ID, REFLOW_TAG_TOKEN);
const input = createInterface({ input: process.stdin });
const queued = [];
let stopped = false;
let timer;

async function poll() {
  try {
    const status = await simulator.poll();
    process.stdout.write(`Simulated tag poll: ${status}\n`);
    if (status === 200 || status === 304) {
      while (queued.length) {
        const status = await simulator.postPickup(queued[0]);
        process.stdout.write(`Simulated pickup: ${status}\n`);
        if (status >= 500 || status === 429) break;
        queued.shift();
      }
    }
  } catch {
    process.stderr.write('Simulated tag offline\n');
  } finally {
    if (!stopped) timer = setTimeout(poll, pollIntervalMs);
  }
}

process.stdout.write('Press Enter to simulate picking up this box.\n');
input.on('line', () => {
  if (simulator.state()) queued.push(simulator.capturePickup());
});
input.on('close', () => { stopped = true; clearTimeout(timer); });
void poll();
