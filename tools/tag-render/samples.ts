import { mkdir, writeFile } from 'node:fs/promises';
import { renderTagSample } from './render.ts';

const output = new URL('../../docs/screenshots/u27/', import.meta.url);
await mkdir(output, { recursive: true });
for (const language of ['en', 'ar'] as const) {
  const sample = renderTagSample(language);
  await writeFile(new URL(`tag-${language}-200x200.png`, output), sample.png);
}
