import { caregiverHref } from '../caregiver/routes';
import type { ClockAccount } from '../clock/types';
import { alertsHref, monitorHref } from '../monitoring/routes';
import {
  bandRecorderHref, demoClockHref, historyHref, publicHref, recordHref, reportsHref, screenHref, type ScreenId, type ShellLanguage,
} from '../shell/routes';

export type Role = NonNullable<ClockAccount>['role'];

type Destination = { href: (lang: ShellLanguage) => string; roles: readonly Role[] };

const patientScreen = (screen: ScreenId): Destination => ({ href: (lang) => screenHref(screen, lang), roles: ['patient'] });

const destinations = {
  home: patientScreen('home'),
  profile: patientScreen('profile'),
  scan: patientScreen('scan'),
  health: patientScreen('health'),
  draft: patientScreen('draft'),
  plan: patientScreen('plan'),
  daily: patientScreen('daily'),
  devices: patientScreen('devices'),
  history: { href: historyHref, roles: ['patient'] },
  alerts: { href: alertsHref, roles: ['patient', 'caregiver'] },
  caregiver: { href: caregiverHref, roles: ['patient', 'caregiver'] },
  console: { href: (lang) => screenHref('console', lang), roles: ['pharmacist'] },
  monitor: { href: monitorHref, roles: ['pharmacist'] },
  reports: { href: reportsHref, roles: ['pharmacist'] },
  record: { href: recordHref, roles: ['pharmacist'] },
  band: { href: bandRecorderHref, roles: ['pharmacist', 'admin'] },
  demo: { href: demoClockHref, roles: ['admin'] },
} as const satisfies Record<string, Destination>;

export type DestinationId = keyof typeof destinations;

const homes = { patient: 'home', caregiver: 'caregiver', pharmacist: 'console', admin: 'demo' } as const satisfies Record<Role, DestinationId>;

// `next` comes from the address bar, so it is a key of the table and never a URL.
export function parseDestination(value: unknown): DestinationId | undefined {
  return typeof value === 'string' && Object.hasOwn(destinations, value) ? value as DestinationId : undefined;
}

export function canOpen(role: Role, destination: DestinationId) {
  const { roles }: Destination = destinations[destination];
  return roles.includes(role);
}

export function homeHref(role: Role, lang: ShellLanguage) {
  return destinations[homes[role]].href(lang);
}

export function landingHref(role: Role, next: DestinationId | undefined, lang: ShellLanguage) {
  return next && canOpen(role, next) ? destinations[next].href(lang) : homeHref(role, lang);
}

const withNext = (href: string, next?: DestinationId) => next ? href + '?next=' + next : href;

export function signInHref(lang: ShellLanguage, next?: DestinationId) {
  return withNext(publicHref('/sign-in', lang), next);
}

export function signUpHref(lang: ShellLanguage, next?: DestinationId) {
  return withNext(publicHref('/sign-up', lang), next);
}
