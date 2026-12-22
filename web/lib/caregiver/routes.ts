import { publicHref, type ShellLanguage } from '../shell/routes';

export function caregiverHref(lang: ShellLanguage) {
  return publicHref('/caregiver', lang);
}
