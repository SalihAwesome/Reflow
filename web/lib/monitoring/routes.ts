import { publicHref, type ShellLanguage } from '../shell/routes';

export function monitorHref(lang: ShellLanguage) {
  return publicHref('/console/monitor', lang);
}
export function alertsHref(lang: ShellLanguage) {
  return publicHref('/alerts', lang);
}
