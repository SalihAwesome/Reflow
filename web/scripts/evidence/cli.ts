import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createModelClient } from '../../lib/ai/client';
import { readBoxPhoto } from '../../lib/ai/box-reader';
import { wallTime } from '../../lib/clock';
import type { ScanEvidence } from '../../lib/reading/scan-receipt';
import { buildBoxEvidence } from './boxes';
import { buildPlanEvidence } from './plans';

async function main() {
  const [command, photoDir, ...extra] = process.argv.slice(2);
  const docs = resolve('..', 'docs');
  if (extra.length || (command === 'plans' && photoDir) || (command !== 'plans' && command !== 'boxes')) {
    throw new Error('Use plans or boxes [path-to-physical-photos].');
  }
  const plan = command === 'plans';
  const inputPath = resolve(docs, 'evidence', plan ? 'plan-review.json' : 'box-input.json');
  const input: unknown = JSON.parse(await readFile(inputPath, 'utf8'));
  const readsPath = resolve(docs, 'evidence', 'box-reads.json');
  const savedInput: unknown = plan || photoDir ? [] : JSON.parse(await readFile(readsPath, 'utf8'));
  const client = !plan && photoDir ? createModelClient() : null;
  const result = plan ? buildPlanEvidence(input) : await buildBoxEvidence(input, {
    saved: savedInput,
    load: photoDir ? (filename) => readFile(resolve(photoDir, filename)) : undefined,
    read: async (jpeg) => {
      if (!client) throw new Error('Set ANTHROPIC_API_KEY in the server environment to read physical boxes.');
      let partial: ScanEvidence['partial'] = null;
      try {
        const ai = await readBoxPhoto(jpeg, {
          client, now: () => new Date(wallTime()), log: (entry) => {
            if (entry.event === 'box-extraction' && entry.outcome === 'unreadable') partial = entry.fields;
          },
        });
        return { ai, partial };
      } catch {
        return { ai: { error: 'ai-unavailable' }, partial };
      }
    },
  });
  if (photoDir && 'reads' in result) await writeFile(readsPath, JSON.stringify(result.reads, null, 2) + '\n');
  const sheetPath = plan ? resolve('..', 'supabase', 'seed', 'evidence-plans.csv') : resolve(docs, 'evidence', 'boxes.csv');
  await writeFile(sheetPath, result.sheet);
  await writeFile(resolve(docs, `evidence-${command}.md`), result.report);
  process.stdout.write(result.report);
}

main().catch((error: unknown) => {
  process.stderr.write((error instanceof Error ? error.message : String(error)) + '\n');
  process.exitCode = 1;
});
