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

export function isShellLanguage(value: string): value is ShellLanguage {
  return languages.some((language) => language === value);
}

export function direction(lang: ShellLanguage) {
  return lang === 'ar' ? 'rtl' : 'ltr';
}

export function screenHref(screen: ScreenId, lang: ShellLanguage) {
  const prefix = lang === 'ar' ? '/ar' : '';
  return prefix + screenPaths[screen] || '/';
}

export function demoClockHref(lang: ShellLanguage) {
  return screenHref('console', lang) + '/demo';
}

export function breakFastHref(lang: ShellLanguage) {
  return screenHref('daily', lang) + '/break-fast';
}

export function reportsHref(lang: ShellLanguage) {
  return '/' + lang + '/console/reports';
}
