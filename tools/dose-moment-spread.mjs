import { readFileSync } from 'node:fs';

const timestamps = process.argv.slice(2);
const [phone, band] = timestamps.map(Number);

if (timestamps.length !== 2
  || timestamps.some((timestamp) => timestamp.length === 0 || /[^0-9]/.test(timestamp))
  || !Number.isSafeInteger(phone) || !Number.isSafeInteger(band)) {
  console.error('Usage: node tools/dose-moment-spread.mjs <phone-fired-at-ms> <band-fired-at-ms>');
  console.error('Use corrected-clock timestamps in Unix milliseconds from the same dose moment and demo run.');
  process.exitCode = 1;
} else {
  const config = new URL('../shared/dose-moment.json', import.meta.url);
  const { maximumSpreadMs } = JSON.parse(readFileSync(config, 'utf8'));
  const spread = Math.abs(phone - band);

  console.log(`Spread: ${spread} ms (limit: ${maximumSpreadMs} ms)`);
  if (spread > maximumSpreadMs) {
    console.log(`Slower device: ${phone > band ? 'phone' : 'band'}`);
  }
}
