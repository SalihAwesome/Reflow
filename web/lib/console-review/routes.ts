import { screenHref, type ShellLanguage } from '../shell/routes';

export function reviewHref(lang: ShellLanguage, caseId?: string) {
  const route = screenHref('console', lang);
  return caseId ? route + '?' + new URLSearchParams({ case: caseId }) : route;
}

export function boxPhotoHref(caseId: string, medicineId: string) {
  return '/api/console/photo?' + new URLSearchParams({ case: caseId, medicine: medicineId });
}
