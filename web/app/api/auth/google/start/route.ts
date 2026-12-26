import { createHash, randomBytes } from 'node:crypto';
import { writeFlow } from '../../../../../lib/accounts/google-cookies';
import { googleClientId } from '../../../../../lib/accounts/google';
import { parseDestination, signInHref } from '../../../../../lib/accounts/roles';
import { isShellLanguage } from '../../../../../lib/shell/routes';
import { supabaseConfiguration } from '../../../../../lib/supabase/session';

const goTo = (location: string) => new Response(null, { status: 303, headers: { Location: location, 'Cache-Control': 'private, no-store' } });

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const asked = searchParams.get('lang') ?? '';
  const lang = isShellLanguage(asked) ? asked : 'en';
  if (!googleClientId()) return goTo(signInHref(lang));

  const verifier = randomBytes(48).toString('base64url');
  await writeFlow({ verifier, lang, next: parseDestination(searchParams.get('next')) });
  const target = new URL('/auth/v1/authorize', supabaseConfiguration().endpoint);
  target.search = new URLSearchParams({
    provider: 'google', redirect_to: origin + '/api/auth/google/callback', prompt: 'select_account',
    code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 's256',
  }).toString();
  return goTo(target.href);
}
