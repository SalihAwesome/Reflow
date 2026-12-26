import { cookies } from 'next/headers';
import { googleCodeSignIn } from '../../../../../lib/accounts/google';
import { clearPending, takeFlow, writePending } from '../../../../../lib/accounts/google-cookies';
import { landingHref } from '../../../../../lib/accounts/roles';
import { accountDetails } from '../../../../../lib/accounts/server';
import { publicHref } from '../../../../../lib/shell/routes';
import { readSupabaseAccessToken, revokeSession, writeSession } from '../../../../../lib/supabase/session';

const goTo = (location: string) => new Response(null, { status: 303, headers: { Location: location, 'Cache-Control': 'private, no-store' } });

// Where Google sends the person back. Every landing place is fixed here or in the table of destinations.
export async function GET(request: Request) {
  const flow = await takeFlow();
  const lang = flow?.lang ?? 'en';
  const page = publicHref('/google', lang);
  await clearPending();
  const code = new URL(request.url).searchParams.get('code');
  if (!flow || !code) return goTo(page + '?step=failed');

  const result = await googleCodeSignIn(code, flow.verifier);
  if (result.kind === 'unavailable') return goTo(page + '?step=failed');
  if (result.kind === 'waiting') return goTo(page + '?step=waiting');

  // Someone who signs in again to delete the account must come back as the same person.
  const current = flow.next === 'account' ? await readSupabaseAccessToken() : undefined;
  if (current) {
    const [before, after] = await Promise.all([accountDetails(current), accountDetails(result.session.access_token)]).catch(() => [null, null]);
    if (!before || before.id !== after?.id) {
      await revokeSession(result.session.access_token);
      return goTo(page + '?step=other');
    }
  }
  if (result.kind === 'signed-in') {
    writeSession(await cookies(), result.session, true);
    return goTo(landingHref(result.role, flow.next, lang));
  }
  await writePending(result.session, { name: result.kind === 'new' ? result.name : '', email: result.email, next: flow.next });
  return goTo(page);
}
