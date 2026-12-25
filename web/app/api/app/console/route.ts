import { z } from 'zod';
import { answerGet, answerPost, refuse } from '../../../../lib/app-api/route';
import { unlessEnded } from '../../../../lib/app-api/session';
import { consoleForApp } from '../../../../lib/console-review/app';
import { commitApproval, loadConsole, saveReview, startRedFlagDraft } from '../../../../lib/console-review/server';

const changes = { edit: saveReview, approve: commitApproval, 'red-flags': startRedFlagDraft };
const command = z.strictObject({ kind: z.enum(['edit', 'approve', 'red-flags']), input: z.record(z.string(), z.unknown()) });

export async function GET(request: Request) {
  const caseId = z.uuid().optional().safeParse(new URL(request.url).searchParams.get('case') ?? undefined);
  if (!caseId.success) return refuse(400);
  return answerGet(async () => {
    const state = await loadConsole(caseId.data);
    return state.kind === 'sign-in' ? null : consoleForApp(state);
  });
}

export async function POST(request: Request) {
  return answerPost(request, command, async ({ kind, input }) =>
    unlessEnded(await changes[kind](input), 'signed-out', 'unavailable'));
}
