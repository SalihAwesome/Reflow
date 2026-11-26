import { NextResponse, type NextRequest } from 'next/server';
import { caregiverHref } from './lib/caregiver/routes';
import { alertsHref, monitorHref } from './lib/monitoring/routes';
import { languageCookie, languageCookieOptions } from './lib/shell/language-preference';
import { demoClockHref, reportsHref, isShellLanguage, screenPaths } from './lib/shell/routes';

const entryPaths = new Set([
  ...Object.values(screenPaths).map((path) => path || '/'),
  demoClockHref('en'), monitorHref('en'), alertsHref('en'), caregiverHref('en'), '/console/reports',
]);

export function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const arabic = path === '/ar' || path.startsWith('/ar/');
  const entry = path === reportsHref('en') ? '/console/reports' : arabic ? path.slice(3) || '/' : path;
  if (request.method !== 'GET' || !entryPaths.has(entry)) return NextResponse.next();

  const choice = request.nextUrl.searchParams.get('language') ?? '';
  const explicit = isShellLanguage(choice);
  if (!explicit && (arabic || request.cookies.get(languageCookie)?.value !== 'ar')) return NextResponse.next();

  const target = request.nextUrl.clone();
  target.pathname = entry === '/console/reports' ? reportsHref(choice === 'en' ? 'en' : 'ar')
    : choice === 'en' ? entry : '/ar' + (entry === '/' ? '' : entry);
  target.searchParams.delete('language');
  const response = NextResponse.redirect(target);
  response.headers.set('Cache-Control', 'private, no-store');
  if (explicit) response.cookies.set(languageCookie, choice, languageCookieOptions);
  return response;
}

export const config = {
  matcher: ['/((?!api/|_next/|.*\\.).*)'],
};
