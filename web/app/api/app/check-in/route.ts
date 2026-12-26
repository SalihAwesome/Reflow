import { z } from 'zod';
import { answerPost } from '../../../../lib/app-api/route';
import { unlessEnded } from '../../../../lib/app-api/session';
import { acknowledgeAlert, recordCheckIn } from '../../../../lib/daily-use/server';

const command = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('save'), entry: z.record(z.string(), z.unknown()) }),
  z.strictObject({ kind: z.literal('acknowledge'), id: z.string() }),
]);

export async function POST(request: Request) {
  return answerPost(request, command, async (input) => {
    const saved = input.kind === 'save' ? await recordCheckIn(input.entry) : await acknowledgeAlert(input.id);
    return unlessEnded({ kind: saved ? 'saved' : 'failed' }, 'failed');
  });
}
