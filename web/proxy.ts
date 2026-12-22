import { NextResponse, type NextRequest } from 'next/server';
import { languageCookie, languageCookieOptions } from './lib/shell/language-preference';
import { isShellLanguage, publicPaths } from './lib/shell/routes';
import {
  clearSession, requestSupabase, sessionSchema, supabaseRefreshCookie, supabaseSessionCookie, writeSession,
} from './lib/supabase/session';

const entryPaths = new Set<string>(publicPaths.map((path) => path || '/'));

// Two requests at once are safe: for ten seconds Supabase accepts the old token again and returns the same session.
async function renewSession(request: NextRequest) {
  const refreshToken = request.cookies.get(supabaseRefreshCookie)?.value;
  if (!refreshToken || request.cookies.has(supabaseSessionCookie)) return null;
  try {
    const response = await requestSupabase('/auth/v1/token?grant_type=refresh_token', { refresh_token: refreshToken });
    if ([400, 401, 403].includes(response.status)) return 'ended';
    // During an outage the cookie stays, and the next request tries again.
    return response.ok ? sessionSchema.parse(await response.json()) : null;
  } catch {
    return null;
  }
}

// The page's address without its language.
function entryPath(path: string) {
  return path.replace(/^\/(?:en|ar)(?=\/|$)/, '') || '/';
}

// The loading screen starts the answer before the page can say "not found", so the status has to come from here.
function missingPage(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (pathname.startsWith('/api/') || entryPaths.has(entryPath(pathname))) return null;
  const target = request.nextUrl.clone();
  if (!/^\/(?:en|ar)\//.test(pathname)) {
    target.pathname = (request.cookies.get(languageCookie)?.value === 'ar' ? '/ar' : '/en') + pathname;
  }
  return NextResponse.rewrite(target, { status: 404 });
}

function languageRedirect(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const arabic = path === '/ar' || path.startsWith('/ar/');
  const entry = arabic ? path.slice(3) || '/' : path;
  if (request.method !== 'GET' || !entryPaths.has(entry)) return null;

  const choice = request.nextUrl.searchParams.get('language') ?? '';
  const explicit = isShellLanguage(choice);
  if (!explicit && (arabic || request.cookies.get(languageCookie)?.value !== 'ar')) return null;

  const target = request.nextUrl.clone();
  target.pathname = choice === 'en' ? entry : '/ar' + (entry === '/' ? '' : entry);
  target.searchParams.delete('language');
  const response = NextResponse.redirect(target);
  response.headers.set('Cache-Control', 'private, no-store');
  if (explicit) response.cookies.set(languageCookie, choice, languageCookieOptions);
  return response;
}

export async function proxy(request: NextRequest) {
  const missing = missingPage(request);
  if (missing) return missing;
  const session = await renewSession(request);
  if (!session) return languageRedirect(request) ?? NextResponse.next();

  // The page that renders now reads the request, and the browser keeps what the response sets.
  if (session !== 'ended') request.cookies.set(supabaseSessionCookie, session.access_token);
  const response = languageRedirect(request) ?? NextResponse.next({ request: { headers: request.headers } });
  response.headers.set('Cache-Control', 'private, no-store');
  if (session === 'ended') clearSession(response.cookies);
  else writeSession(response.cookies, session, true);
  return response;
}

export const config = {
  matcher: ['/((?!_next/|.*\\.).*)'],
};
