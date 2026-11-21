import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

// U09: builds shared/gs1-ai.json from GS1's Barcode Syntax Dictionary in docs/sources/.
// The barcode parser needs each AI's data length, and whether an FNC1 separator ends it.
// Run from web/: node scripts/gs1-ai-table.mjs

const root = new URL('../../', import.meta.url);
export const dictionaryPath = fileURLToPath(new URL('docs/sources/gs1-syntax-dictionary.txt', root));
export const tablePath = fileURLToPath(new URL('shared/gs1-ai.json', root));

export const upstream = {
  file: 'docs/sources/gs1-syntax-dictionary.txt',
  repository: 'https://github.com/gs1/gs1-syntax-dictionary',
  commit: 'c63d8a12210dd0cfaceac4aae45ccf57b48eb15b',
  licence: 'Apache-2.0',
};

const flagChars = /^[*!?"$%&'()+,\-./:;<=>@[\\\]^_`{|}~]+$/;
const component = /^(\[)?([NXYZ])(?:(\d+)|(\d*)\.\.(\d+))(\])?$/;

function parseComponent(token) {
  const typePart = token.split(',')[0];
  const match = component.exec(typePart);
  if (!match) return null;
  const [, open, type, fixed, low, high, close] = match;
  if (Boolean(open) !== Boolean(close)) throw new Error('Unbalanced optional component: ' + token);
  const max = Number(fixed ?? high);
  const min = fixed === undefined ? Number(low || 1) : max;
  return { optional: Boolean(open), numeric: type === 'N', min, max };
}

function expandAis(token) {
  const range = /^(\d{2,4})(?:-(\d{2,4}))?$/.exec(token);
  if (!range) throw new Error('Not an AI or AI range: ' + token);
  const [, first, last = first] = range;
  if (first.length !== last.length) throw new Error('Range ends differ in length: ' + token);
  const ais = [];
  for (let ai = Number(first); ai <= Number(last); ai += 1) {
    ais.push(String(ai).padStart(first.length, '0'));
  }
  return ais;
}

export function parseDictionary(text) {
  const ais = {};
  for (const rawLine of text.split('\n')) {
    const line = rawLine.split('#')[0].trim();
    if (!line) continue;
    const tokens = line.split(/\s+/);
    const aiTokens = expandAis(tokens.shift());
    const flags = tokens[0] && flagChars.test(tokens[0]) ? tokens.shift() : '';
    const parts = [];
    for (const token of tokens) {
      const part = parseComponent(token);
      if (!part) break;
      parts.push(part);
    }
    if (!parts.length) throw new Error('No data specification on line: ' + rawLine);
    const entry = {
      fnc1: !flags.includes('*'),
      numeric: parts.every((part) => part.numeric),
      min: parts.filter((part) => !part.optional).reduce((sum, part) => sum + part.min, 0),
      max: parts.reduce((sum, part) => sum + part.max, 0),
    };
    for (const ai of aiTokens) {
      if (ais[ai]) throw new Error('Repeated AI ' + ai);
      ais[ai] = entry;
    }
  }
  return ais;
}

export async function buildTable() {
  const ais = parseDictionary(await readFile(dictionaryPath, 'utf8'));
  // One AI per line keeps the file short enough to review against the dictionary.
  const lines = Object.entries(ais).map(([ai, spec]) => '    ' + JSON.stringify(ai) + ': ' + JSON.stringify(spec));
  const head = JSON.stringify({ status: 'verified', source: upstream }, null, 2).slice(0, -2);
  return head + ',\n  "ais": {\n' + lines.join(',\n') + '\n  }\n}\n';
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await writeFile(tablePath, await buildTable());
  console.log('Wrote ' + tablePath);
}
