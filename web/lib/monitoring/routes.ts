import type { ShellLanguage } from '../shell/routes';

export function monitorHref(lang: ShellLanguage) {
  return (lang === 'ar' ? '/ar' : '') + '/console/monitor';
}
export function alertsHref(lang: ShellLanguage) {
  return (lang === 'ar' ? '/ar' : '') + '/alerts';
}
