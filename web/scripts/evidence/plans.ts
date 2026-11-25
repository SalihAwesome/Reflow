import { createHash } from 'node:crypto';
import { z } from 'zod';
import sourceMedicines from '../../../supabase/seed/fake-abu-khalid-medicines.json';
import caseSeed from '../../../supabase/seed/fake-plan-evidence-cases.json';
import riskSeed from '../../../supabase/seed/fake-risk-answers.json';
import { missingSchema, parseMedicineId } from '../../lib/contracts';
import type { Confirmation, Medicine, Patient } from '../../lib/contracts/model';
import { checkPlan, draftPlan, fastingWindow, fixtureFastingWindow, riskScore } from '../../lib/engine';
import { csv, markdownText, rate } from './report';

const nonempty = z.string().trim().min(1);
const findings = z.array(z.strictObject({
  lineId: nonempty,
  verdict: z.enum(['agree', 'disagree']),
  dangerousError: nonempty.nullable(),
  note: nonempty.nullable(),
}));
const reviewSchema = z.union([
  z.strictObject({ reviewer: z.null(), reason: nonempty, lines: z.tuple([]) }),
  z.strictObject({ reviewer: nonempty, reason: z.null(), lines: findings }),
]);

const fixture = { value: null, reason: 'Value not supplied for this fictional case.' };
const { city, date } = fixtureFastingWindow();
const window = fastingWindow(city, date);
const nextDate = new Date(Date.parse(date) + 86_400_000).toISOString().slice(0, 10);
const nextWindow = fastingWindow(city, nextDate);
const medicines = new Map(sourceMedicines.medicines.map((entry) => [entry.productId, {
  id: parseMedicineId(entry.id),
  productId: entry.productId,
  activeIngredient: fixture,
  strength: typeof entry.strength === 'string' ? entry.strength : missingSchema.parse(entry.strength),
  form: fixture,
  frequency: { timesPerDay: entry.timesPerDay, source: 'patient-entered' },
  photo: fixture,
  matchConfidence: fixture,
  tagId: fixture,
} satisfies Medicine]));

function draftCase(caseId: string, productIds: readonly string[]) {
  const patient: Patient = {
    id: caseId, city, language: 'en',
    conditions: ['answered:pregnancy', 'answered:red-flags'],
    ageYears: fixture, weightKg: fixture, caregiverId: fixture, consents: [], fake: true,
  };
  const inputs = productIds.map((productId) => {
    const input = medicines.get(productId);
    if (!input) throw new Error(`Unknown medicine in ${caseId}: ${productId}`);
    return input;
  });
  const confirmations: Confirmation[] = inputs.map(({ id, productId }) => ({
    kind: 'confirmed', medicineId: id, productId, confirmedAt: window.fajr,
  }));
  const treatment = riskSeed.answers.treatment.filter((answer) => (
    (answer === 'standard-basal-insulin' && productIds.includes('insulin-glargine'))
    || (answer === 'modern-sulfonylurea' && productIds.includes('gliclazide-mr'))
  ));
  const risk = riskScore({ ...riskSeed.answers, treatment: treatment.length > 0 ? treatment : 'nutrition-or-monotherapy' });
  const draft = draftPlan(patient, inputs, window, { confirmations, risk, fastAnyway: sourceMedicines.fastAnyway });
  const check = checkPlan(draft, {
    patient, medicines: inputs, window, nextWindow, suhoorMealTime: null, wakeTime: fixture, risk, confirmations,
  });

  const inputSummary = inputs.map(({ id, productId, strength, frequency }) => ({ id, productId, strength, frequency }));
  return draft.lines.map((line, index) => {
    const medicine = inputSummary.find(({ id }) => id === line.medicineId);
    if (!medicine) throw new Error(`The draft returned an unknown medicine in ${caseId}`);
    const details = {
      caseId, position: index + 1, medicine, inputSummary, window, risk, fasting: draft.fasting,
      line, issues: check.issues.filter(({ medicineIds }) => medicineIds.length === 0 || medicineIds.includes(line.medicineId)),
    };
    const digest = createHash('sha256').update(JSON.stringify(details)).digest('hex');
    return { ...details, lineId: `${caseId}-${details.position}-${digest.slice(0, 16)}` };
  });
}

export function buildPlanEvidence(input: unknown) {
  const review = reviewSchema.parse(input);
  const rows = caseSeed.cases.flatMap(({ id, medicines }) => draftCase(id, medicines));
  const ids = new Set(rows.map(({ lineId }) => lineId));
  const byId = new Map<string, z.infer<typeof findings>[number]>();
  for (const finding of review.lines) {
    if (!ids.has(finding.lineId) || byId.has(finding.lineId)) {
      throw new Error(`Unknown or duplicate plan review row: ${finding.lineId}`);
    }
    byId.set(finding.lineId, finding);
  }
  const agreed = review.lines.filter(({ verdict }) => verdict === 'agree').length;
  const disagreements = review.lines.filter(({ verdict }) => verdict === 'disagree');
  const dangerous = review.lines.filter(({ dangerousError }) => dangerousError !== null);
  const report = [
    '# Plan check evidence',
    '',
    'The engine drafted fictional cases using the demo medicine schedules and the existing rules. These cases share a source profile. The rulebook contains clinical drafts.',
    '',
    review.reviewer === null ? markdownText(review.reason) : `Reviewer supplied by the team: ${markdownText(review.reviewer)}.`,
    '',
    '| Measure | Result |',
    '| --- | --- |',
    `| Medicine lists | ${caseSeed.cases.length} |`,
    `| Draft lines | ${rows.length} |`,
    `| Reviewed lines | ${review.lines.length} |`,
    `| Unreviewed lines | ${rows.length - review.lines.length} |`,
    `| Agree | ${agreed} |`,
    `| Disagree | ${disagreements.length} |`,
    `| Agreement rate | ${rate(agreed, review.lines.length)} |`,
    `| Dangerous errors reported | ${review.lines.length ? dangerous.length : 'Pending'} |`,
    '',
    '## Disagreements',
    '',
    ...(disagreements.length ? disagreements.map(({ lineId, note }) => `- \`${lineId}\`. ${markdownText(note ?? 'Reason pending.')}`) : [
      review.lines.length ? 'The reviewed lines contain no disagreements.' : 'Pending line review.',
    ]),
    '',
    '## Dangerous errors',
    '',
    ...(dangerous.length ? dangerous.map(({ lineId, dangerousError }) => `- \`${lineId}\`. ${markdownText(dangerousError ?? '')}`) : [
      review.lines.length ? 'The reviewed lines contain no reported dangerous errors.' : 'Pending line review.',
    ]),
    '',
    'Each row in the sheet contains one draft line, the case inputs, and the whole-plan issues relevant to that line.',
    '',
    '[Raw plan sheet](../supabase/seed/evidence-plans.csv) · [Review entries](evidence/plan-review.json) · [Fictional case lists](../supabase/seed/fake-plan-evidence-cases.json)',
    '',
  ].join('\n');
  const sheet = csv(
    ['line_id', 'case_id', 'fake', 'product_id', 'usual_strength', 'usual_frequency', 'line_kind', 'slot', 'dose', 'labels', 'engine_line',
      'case_products', 'fasting_date', 'risk_category', 'risk_score', 'fasting_advice', 'plan_check_issues',
      'verdict', 'dangerous_error', 'note'],
    rows.map(({ lineId, caseId, medicine, line, inputSummary, window, risk, fasting, issues }) => {
      const finding = byId.get(lineId);
      return [lineId, caseId, 'true', medicine.productId, JSON.stringify(medicine.strength),
        JSON.stringify(medicine.frequency), line.kind, line.slot,
        JSON.stringify(line.dose), JSON.stringify(line.labels), JSON.stringify(line),
        inputSummary.map(({ productId }) => productId).join(', '), window.date, risk.category, risk.score, fasting.kind,
        JSON.stringify(issues), finding?.verdict ?? null, finding?.dangerousError ?? null, finding?.note ?? null];
    }),
  );
  return { rows, report, sheet };
}
