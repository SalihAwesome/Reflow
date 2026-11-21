// Posts each demo photo in data/boxes/ to a running app and prints the reading.
// Usage, from web/ with the app running and ANTHROPIC_API_KEY set on the server:
//   node scripts/read-demo-boxes.mjs http://localhost:3000
// The photos must be JPEG files of at most maxUploadBytes in shared/box-reading.json.
import { readdir, readFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const baseUrl = process.argv[2] ?? 'http://localhost:3000';
const boxesDir = fileURLToPath(new URL('../../data/boxes/', import.meta.url));

let names;
try {
  names = (await readdir(boxesDir)).filter((name) => /\.jpe?g$/i.test(name)).sort();
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
  names = [];
}
if (names.length === 0) {
  console.error('No JPEG photos in ' + boxesDir + '. The demo box photos are NEEDS HUMAN.');
  process.exit(1);
}

for (const name of names) {
  const body = new FormData();
  body.append('photo', new Blob([await readFile(join(boxesDir, name))], { type: 'image/jpeg' }), basename(name));
  const response = await fetch(new URL('/api/read-box', baseUrl), { method: 'POST', body });
  console.log(name + ' ' + response.status + ' ' + JSON.stringify(await response.json()));
}
