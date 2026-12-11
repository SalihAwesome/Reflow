import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { startVitest } from 'vitest/node';

// The story runs the app's server code, so it needs Vitest to compile and to stand in for the browser's cookies.
const vitest = await startVitest('test', [], {
  run: true, watch: false, include: ['scripts/demo/story.ts'], testTimeout: 120_000,
});
await vitest.close();
if (process.exitCode) process.exit();

const seed = new URL('../../supabase/seed/', import.meta.url);
const ids = JSON.parse(readFileSync(new URL('demo-accounts.json', seed), 'utf8')).map(({ id }) => id);
// The CLI reads the local database of SUPABASE_WORKDIR, or of this repository.
const query = `select reflow_private.save_demo('{${ids.join()}}') as demo`;
const saved = spawnSync(`npx supabase db query --output-format json "${query}"`, {
  cwd: new URL('..', seed), shell: true, encoding: 'utf8', maxBuffer: 2 ** 26,
});
if (saved.status !== 0) throw new Error('Could not read the demo from the local database:\n' + saved.stderr);
const { tables, ...demo } = JSON.parse(saved.stdout).rows[0].demo;
// One row per line, so a change to the story is a readable diff.
const rows = Object.entries(tables).map(([table, entries]) =>
  `    ${JSON.stringify(table)}: [\n${entries.map((entry) => '      ' + JSON.stringify(entry)).join(',\n')}\n    ]`);
const rest = Object.entries(demo).map(([key, value]) => `  ${JSON.stringify(key)}: ${JSON.stringify(value)},\n`).join('');
writeFileSync(new URL('demo.json', seed), `{\n${rest}  "tables": {\n${rows.join(',\n')}\n  }\n}\n`);
console.log('Saved supabase/seed/demo.json');
