import { z } from 'zod';
import { confirmGoogle, finishGoogle, replaceGooglePassword } from '../../../../lib/accounts/google';
import { deleteOwnAccount } from '../../../../lib/accounts/owner';
import { signUpRoles } from '../../../../lib/accounts/roles';
import { answerPost } from '../../../../lib/app-api/route';
import { readSupabaseAccessToken } from '../../../../lib/supabase/session';

const input = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('google-finish'), role: z.enum(signUpRoles), name: z.string(),
    workplace: z.string().optional(), licence: z.string().optional(),
  }),
  z.object({ kind: z.literal('google-confirm'), password: z.string() }),
  z.object({ kind: z.literal('google-replace'), password: z.string() }),
  z.object({ kind: z.literal('delete'), password: z.string().nullable() }),
]);

export function POST(request: Request) {
  return answerPost(request, input, async (body) => {
    const token = await readSupabaseAccessToken();
    if (!token) return null;
    switch (body.kind) {
      case 'google-finish':
        return finishGoogle(token, body);
      case 'google-confirm':
        return confirmGoogle(token, body.password);
      case 'google-replace':
        return replaceGooglePassword(token, body.password);
      case 'delete':
        return { kind: await deleteOwnAccount(token, body.password) };
    }
  });
}
