import { z } from 'zod';
import { clientAddress } from '../../../../lib/accounts/attempts';
import { googleTokenSignIn } from '../../../../lib/accounts/google';
import { changeForgottenPassword, createAccount, sendResetLink } from '../../../../lib/accounts/register';
import { signUpRoles } from '../../../../lib/accounts/roles';
import { demoSession, passwordSession } from '../../../../lib/accounts/server';
import { answerPost } from '../../../../lib/app-api/route';
import { languages } from '../../../../lib/shell/routes';

// Plain strings here, so that a wrong field gets the answer of the rule and not "bad request".
const input = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('sign-up'), role: z.enum(signUpRoles), name: z.string(), email: z.string(), password: z.string(),
    workplace: z.string().optional(), licence: z.string().optional(),
  }),
  z.object({ kind: z.literal('demo'), role: z.enum(['patient', 'caregiver', 'pharmacist']) }),
  z.object({ kind: z.literal('forgot'), lang: z.enum(languages), email: z.string() }),
  z.object({ kind: z.literal('reset'), token: z.string().min(1), password: z.string() }),
  z.object({ kind: z.literal('google'), idToken: z.string().min(1), nonce: z.string().min(1) }),
]);

export function POST(request: Request) {
  return answerPost(request, input, async (body) => {
    switch (body.kind) {
      case 'sign-up': {
        const account = await createAccount(body, clientAddress(request.headers));
        if (account.kind !== 'created') return account;
        const session = await passwordSession(account.email, account.password);
        return session.kind === 'signed-in' ? session : { kind: 'sign-in' };
      }
      case 'demo':
        return demoSession(body.role);
      case 'forgot':
        return sendResetLink(body.lang, body.email, clientAddress(request.headers));
      case 'reset':
        return { kind: await changeForgottenPassword(body.token, body.password) };
      case 'google':
        return googleTokenSignIn(body.idToken, body.nonce);
    }
  }, 'no-session');
}
