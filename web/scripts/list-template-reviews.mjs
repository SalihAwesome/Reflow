import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const langs = ['en', 'ar'];

// Every template whose reviewedBy is null, by language, then file, then file order.
// Only a person writes a name in reviewedBy.
export async function listOpenReviews(sharedDir) {
  const open = [];
  for (const lang of langs) {
    const dir = join(sharedDir, 'templates', lang);
    const names = (await readdir(dir)).filter((name) => name.endsWith('.json')).sort();
    for (const name of names) {
      const file = JSON.parse(await readFile(join(dir, name), 'utf8'));
      for (const [id, entry] of Object.entries(file)) {
        if (entry.reviewedBy === null) open.push({ lang, file: name, id });
      }
    }
  }
  return open;
}

if (import.meta.main) {
  const open = await listOpenReviews(fileURLToPath(new URL('../../shared/', import.meta.url)));
  for (const lang of langs) {
    const rows = open.filter((row) => row.lang === lang);
    console.log(lang + ': ' + rows.length + ' templates with reviewedBy: null');
    for (const row of rows) console.log('  ' + lang + '/' + row.file + '  ' + row.id);
  }
}
