import { z } from 'zod';
import { answerGet, answerPost } from '../../../../lib/app-api/route';
import { unlessEnded } from '../../../../lib/app-api/session';
import { answerInput } from '../../../../lib/intake/model';
import { assessHealth, loadHealth } from '../../../../lib/intake/server';

const submission = answerInput.extend({ save: z.boolean() });

export async function GET() {
  return answerGet(async () => {
    const state = await loadHealth();
    if (state.kind !== 'ready') return unlessEnded(state, 'profile', 'scan', 'unavailable');
    const { intake, patient, pharmacy } = state;
    return { kind: state.kind, intakeId: intake.id, submitted: intake.submitted, sex: patient.sex ?? null, pharmacyName: pharmacy.name };
  });
}

export async function POST(request: Request) {
  return answerPost(request, submission, async ({ save, ...input }) =>
    unlessEnded(await assessHealth(input, save), 'stale', 'unavailable'));
}
