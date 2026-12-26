export const languages = ['en', 'ar'] as const;
export type ShellLanguage = (typeof languages)[number];

export const screenPaths = {
  home: '',
  profile: '/profile',
  scan: '/scan',
  health: '/health',
  draft: '/draft',
  plan: '/plan',
  daily: '/daily',
  devices: '/devices',
  console: '/console',
} as const;

export type ScreenId = keyof typeof screenPaths;

// Every page, without its language prefix. The English rewrites and the language redirect both read this list.
export const publicPaths = [
  ...Object.values(screenPaths), '/daily/break-fast', '/daily/history', '/sign-in', '/sign-up', '/google', '/forgot-password',
  '/reset-password', '/offline', '/help', '/privacy', '/about', '/account', '/alerts', '/caregiver', '/console/access', '/console/monitor', '/console/reports', '/console/record', '/console/band', '/console/demo',
  '/chat', '/console/chat',
] as const;

export type PublicPath = (typeof publicPaths)[number];

// The page's address without its language. A link to an address that starts with two slashes would open another site.
export const entryPath = (path: string) => path.replace(/^\/(?:en|ar)(?=\/|$)/, '').replace(/^\/*/, '/');

export function isShellLanguage(value: string): value is ShellLanguage {
  return languages.some((language) => language === value);
}

export function direction(lang: ShellLanguage) {
  return lang === 'ar' ? 'rtl' : 'ltr';
}

export function publicHref(path: PublicPath, lang: ShellLanguage) {
  const prefix = lang === 'ar' ? '/ar' : '';
  return prefix + path || '/';
}

export function screenHref(screen: ScreenId, lang: ShellLanguage) {
  return publicHref(screenPaths[screen], lang);
}

export function demoClockHref(lang: ShellLanguage) {
  return publicHref('/console/demo', lang);
}

export function breakFastHref(lang: ShellLanguage) {
  return publicHref('/daily/break-fast', lang);
}

export function historyHref(lang: ShellLanguage) {
  return publicHref('/daily/history', lang);
}

export function recordHref(lang: ShellLanguage, patient?: string) {
  return publicHref('/console/record', lang) + (patient ? '?' + new URLSearchParams({ patient }) : '');
}

export function reportsHref(lang: ShellLanguage) {
  return publicHref('/console/reports', lang);
}

export function chatHref(lang: ShellLanguage, other?: string) {
  return publicHref('/chat', lang) + (other ? '?' + new URLSearchParams({ with: other }) : '');
}

export function consoleChatHref(lang: ShellLanguage, patient?: string) {
  return publicHref('/console/chat', lang) + (patient ? '?' + new URLSearchParams({ patient }) : '');
}

export function bandRecorderHref(lang: ShellLanguage) {
  return publicHref('/console/band', lang);
}
