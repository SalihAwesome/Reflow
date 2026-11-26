import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const run = (args) => {
  const result = spawnSync(process.execPath, args, { stdio: 'inherit' });
  if (result.error) throw result.error;
  return result.status ?? 1;
};

// Compile the CLI and its dependency graph with the installed TypeScript compiler.
// Keep the output under web so emitted modules resolve the existing node_modules.
const output = mkdtempSync(join('node_modules', '.reflow-evidence-'));
try {
  writeFileSync(join(output, 'package.json'), '{"type":"commonjs"}');
  process.exitCode = run(['scripts/compile-reflow-data.mjs'])
    || run([require.resolve('typescript/bin/tsc'), '--ignoreConfig', '--rootDir', '..', '--outDir', output,
      '--target', 'es2022', '--module', 'node20', '--allowJs', '--resolveJsonModule', '--esModuleInterop', '--skipLibCheck',
      '--strict', 'scripts/evidence/cli.ts'])
    || run(['--conditions=react-server', join(output, 'web', 'scripts', 'evidence', 'cli.js'), ...process.argv.slice(2)]);
} finally {
  rmSync(output, { recursive: true, force: true });
}
