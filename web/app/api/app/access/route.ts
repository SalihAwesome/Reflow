import { z } from 'zod';
import { changeAccess, loadAccess } from '../../../../lib/accounts/access';
import { answerGet, answerPost } from '../../../../lib/app-api/route';
import { unlessEnded } from '../../../../lib/app-api/session';

const change = z.looseObject({ kind: z.enum(['approve', 'reject', 'phone']) });

export async function GET() {
  return answerGet(async () => unlessEnded(await loadAccess(), 'forbidden', 'unavailable'));
}

export async function POST(request: Request) {
  return answerPost(request, change, async (input) => unlessEnded(await changeAccess(input), 'unavailable'));
}
