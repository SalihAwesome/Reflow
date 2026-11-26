import { decode } from 'jpeg-js';
import { z } from 'zod';
import { drugCatalog, type DrugCatalog } from '../../lib/contracts/drugs';
import { decodePixels } from '../../lib/reading/barcode';
import { readBoxErrorSchema, readBoxResponseSchema } from '../../lib/reading/box-reading-response';
import { evaluateBox, matchEvidence, type BoxMatch } from '../../lib/reading/match-box';
import { photoHash, type ScanEvidence } from '../../lib/reading/scan-receipt';
import { csv, markdownText, rate } from './report';

const nonempty = z.string().trim().min(1);
const sha256 = z.string().regex(/^[a-f0-9]{64}$/u);
const expected = z.union([
  z.strictObject({ productId: nonempty, label: nonempty, reason: z.null() }),
  z.strictObject({ productId: z.null(), label: nonempty, reason: nonempty }),
]);
const box = z.strictObject({
  id: nonempty.regex(/^[a-zA-Z0-9_-]+$/u),
  photo: nonempty.regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]*\.jpe?g$/iu),
  expected,
  confirmation: z.strictObject({
    photoSha256: sha256,
    suggestedProductId: nonempty,
    caught: z.boolean(),
    note: nonempty,
  }).nullable(),
});
const inputSchema = z.union([
  z.strictObject({ reason: nonempty, boxes: z.null() }),
  z.strictObject({ reason: z.null(), boxes: z.array(box).min(1) }),
]);
const partialField = z.strictObject({ value: z.string().nullable(), confidence: z.number().min(0).max(1) });
const savedReads = z.array(z.strictObject({
  id: nonempty,
  photo: nonempty,
  photoSha256: sha256,
  code: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('code'), gtin: nonempty, format: nonempty, raw: z.string() }),
    z.strictObject({ kind: z.literal('no-code'), reason: nonempty }),
  ]),
  ai: z.union([readBoxResponseSchema, readBoxErrorSchema]),
  partial: z.strictObject({
    brand: partialField, activeIngredient: partialField, strength: partialField, form: partialField,
  }).nullable(),
}));

export type EvidenceReader = (jpeg: Uint8Array) => Promise<Pick<ScanEvidence, 'ai' | 'partial'>>;
type PhotoLoader = (filename: string) => Promise<Uint8Array>;
type Box = z.infer<typeof box>;
type SavedRead = z.infer<typeof savedReads>[number];
type Outcome = 'correct' | 'wrong' | 'unresolved';
const methods = [['barcode', 'Barcode only'], ['aiOnly', 'AI only'], ['overall', 'Overall']] as const;

function outcome(match: BoxMatch, box: Box): Outcome {
  if (match.kind === 'unconfirmed') return 'unresolved';
  return match.productId === box.expected.productId ? 'correct' : 'wrong';
}

async function capture(box: Box, jpeg: Uint8Array, read: EvidenceReader): Promise<SavedRead> {
  const pixels = decode(jpeg, { useTArray: true, maxResolutionInMP: 8, maxMemoryUsageInMB: 64 });
  const code = decodePixels(pixels);
  const { ai, partial } = await read(jpeg);
  return { id: box.id, photo: box.photo, photoSha256: photoHash(jpeg), code, ai, partial };
}

function inspect(box: Box, { code, ai, partial, photoSha256 }: SavedRead, catalog: DrugCatalog) {
  const gtin = code.kind === 'code' ? code.gtin : null;
  const codeConflict = code.kind === 'no-code' && code.reason === 'conflicting-gtins';
  const evidence: ScanEvidence = {
    // The offline measurement has no patient, session, or browser barcode.
    patientId: '', photoHash: photoSha256, barcode: gtin, browserBarcode: null, codeConflict, ai, partial,
  };
  const matches = {
    barcode: evaluateBox(gtin, null, catalog, codeConflict),
    aiOnly: matchEvidence({ ...evidence, barcode: null, codeConflict: false }, catalog),
    overall: matchEvidence(evidence, catalog),
  };
  const confirmation = matches.overall.kind === 'matched' && outcome(matches.overall, box) === 'wrong'
    && photoSha256 === box.confirmation?.photoSha256
    && matches.overall.productId === box.confirmation?.suggestedProductId ? box.confirmation : null;
  return { ...box, photoSha256, code, ai, partial, matches, confirmation };
}

export async function buildBoxEvidence(
  input: unknown,
  { read, load, saved = [], catalog = drugCatalog }: {
    read: EvidenceReader; load?: PhotoLoader; saved?: unknown; catalog?: DrugCatalog;
  },
) {
  const { reason, boxes: suppliedBoxes } = inputSchema.parse(input);
  const boxes = suppliedBoxes ?? [];
  if (new Set(boxes.map(({ id }) => id)).size !== boxes.length
    || new Set(boxes.map(({ photo }) => photo.toLowerCase())).size !== boxes.length) {
    throw new Error('Each evidence box needs a distinct ID and JPEG filename.');
  }
  const ids = new Set(catalog.drugs.map(({ id }) => id));
  for (const { id, expected } of boxes) {
    if (expected.productId !== null && !ids.has(expected.productId)) {
      throw new Error(`Unknown reference product for ${id}: ${expected.productId}`);
    }
  }
  const reads = load ? [] : savedReads.parse(saved);
  if (load) {
    for (const box of boxes) {
      reads.push(await capture(box, await load(box.photo), read));
    }
  }
  const byId = new Map(reads.map((entry) => [entry.id, entry]));
  if (reads.length !== boxes.length || byId.size !== reads.length) {
    throw new Error('Saved reads do not match the box manifest. Run the command with the physical-box photo directory.');
  }
  const rows = boxes.map((box) => {
    const entry = byId.get(box.id);
    if (!entry || entry.photo !== box.photo) throw new Error(`No saved reading for ${box.id} and ${box.photo}.`);
    return inspect(box, entry, catalog);
  });
  const misses = methods.flatMap(([method, label]) => rows.flatMap((row) => {
    const result = row.matches[method];
    const score = outcome(result, row);
    if (score === 'correct') return [];
    const detail = result.kind === 'matched' ? result.productId
      : method === 'aiOnly' && 'error' in row.ai ? row.ai.error : result.reason;
    return [`- ${row.id} · ${label} · ${score} (${markdownText(detail)}). Expected ${markdownText(row.expected.label)}.`];
  }));
  const wrong = rows.filter((row) => outcome(row.matches.overall, row) === 'wrong');
  const tested = wrong.filter(({ confirmation }) => confirmation !== null);
  const caught = tested.filter(({ confirmation }) => confirmation?.caught).length;
  const report = [
    '# Box-reading evidence',
    '',
    reason === null ? 'Scores use the reference product supplied for each physical box.' : markdownText(reason),
    '',
    'The barcode and AI counts measure exact product identification through the catalog. Overall uses the U11 cross-check before patient confirmation. The raw sheet includes the AI extraction and every unresolved result.',
    '',
    `Physical boxes processed: ${rows.length}.`,
    '',
    '| Method | Correct | Wrong product | Unresolved | Accuracy |',
    '| --- | --- | --- | --- | --- |',
    ...methods.map(([method, label]) => {
      const scores = rows.map((row) => outcome(row.matches[method], row));
      const correct = scores.filter((score) => score === 'correct').length;
      const wrong = scores.filter((score) => score === 'wrong').length;
      return `| ${label} | ${correct} | ${wrong} | ${scores.length - correct - wrong} | ${rate(correct, scores.length)} |`;
    }),
    '',
    '| Confirmation check | Result |',
    '| --- | --- |',
    `| Wrong overall suggestions tested | ${tested.length} |`,
    `| Wrong overall suggestions caught | ${caught} |`,
    `| Wrong overall suggestions missed by confirmation | ${tested.length - caught} |`,
    `| Confirmation pending | ${wrong.length - tested.length} |`,
    `| Caught among tested suggestions | ${rate(caught, tested.length)} |`,
    '',
    '## Misses',
    '',
    ...(misses.length ? misses : [rows.length ? 'Every method identified every box in the sample.' : 'Pending physical-box runs.']),
    '',
    '## Misses at confirmation',
    '',
    ...(tested.length > caught ? tested.flatMap(({ id, confirmation }) => confirmation && !confirmation.caught
      ? [`- ${id} · ${markdownText(confirmation.note)}`] : []) : [
      tested.length ? 'The teammate caught every wrong suggestion they tested.' : 'No confirmation results are available.',
    ]),
    '',
    '[Raw box sheet](evidence/boxes.csv) · [Saved readings](evidence/box-reads.json) · [Box manifest](evidence/box-input.json)',
    '',
  ].join('\n');
  const sheet = csv(
    ['box_id', 'photo', 'photo_sha256', 'expected_label', 'expected_product_id', 'reference_reason', 'barcode_read',
      'ai_read', 'partial_ai_read', 'barcode_match', 'barcode_outcome', 'ai_match', 'ai_outcome',
      'overall_match', 'overall_outcome', 'confirmation_caught', 'confirmation_note'],
    rows.map((row) => [
      row.id, row.photo, row.photoSha256, row.expected.label, row.expected.productId, row.expected.reason, JSON.stringify(row.code),
      JSON.stringify(row.ai), row.partial === null ? null : JSON.stringify(row.partial),
      ...methods.flatMap(([method]) => [JSON.stringify(row.matches[method]), outcome(row.matches[method], row)]),
      row.confirmation === null ? null : String(row.confirmation.caught), row.confirmation?.note ?? null,
    ]),
  );
  return { rows, report, sheet, reads };
}
