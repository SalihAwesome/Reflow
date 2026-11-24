import type { ShellLanguage } from '../shell/routes';

export function caregiverHref(lang: ShellLanguage) {
  return (lang === 'ar' ? '/ar' : '') + '/caregiver';
}
