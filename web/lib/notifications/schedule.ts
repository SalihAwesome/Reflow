import { topics, type SlotId } from '../contracts';
import type { PatientPlan } from '../patient-plan/model';
import { buildPatientDay, type ScheduledDose } from '../patient-plan/schedule';

const minute = 60_000;
const lifetimeMs = topics.notifications.delivery.value.ttlSeconds * 1_000;
const warningMinutes = topics.slots.suhoorReminderMinutes.value;

export type Reminder =
  | { kind: 'dose'; tag: string; slot: SlotId | null; expiresAt: number; doseIds: string[] }
  | { kind: 'suhoor-deadline'; tag: string; minutes: number; expiresAt: number; doseIds: string[] };

export async function doseOccurrenceId(lineId: string, at: number) {
  const input = new TextEncoder().encode(lineId + '/' + new Date(at).toISOString());
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', input)).slice(0, 16);
  // RFC 9562 UUIDv8, derived from the version-specific line and occurrence time.
  hash[6] = (hash[6] & 0x0f) | 0x80;
  hash[8] = (hash[8] & 0x3f) | 0x80;
  const hex = Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

const doseExpiresAt = (dose: ScheduledDose) => dose.fajr === null ? dose.time + lifetimeMs : Math.min(dose.time + lifetimeMs, dose.fajr);

async function doseReminder(dose: ScheduledDose): Promise<Reminder> {
  const tag = await doseOccurrenceId(dose.line.id, dose.time);
  return { kind: 'dose', tag, slot: dose.line.slot, expiresAt: doseExpiresAt(dose), doseIds: [tag] };
}

export async function localDoseNotification(plan: PatientPlan, city: string, before: number, now: number) {
  const day = buildPatientDay(city, [plan], new Date(now));
  // A resuming tab or a demo clock jump must not replay stale countdowns.
  if (now - before > 2_000) return [];
  return Promise.all((day?.doses ?? []).filter(({ time }) => time > before && time <= now).map(doseReminder));
}

export async function dueNotifications(
  plan: PatientPlan, city: string, now: number, taken: ReadonlySet<string> = new Set(),
) {
  const day = buildPatientDay(city, [plan], new Date(now));
  const doses = day?.doses ?? [];
  const due = await Promise.all(
    doses.filter((dose) => dose.time <= now && now < doseExpiresAt(dose)).map(doseReminder),
  );
  const warnings = new Map<number, ScheduledDose[]>();
  for (const dose of doses) {
    if (dose.line.slot !== 'suhoor' || dose.fajr === null) continue;
    const warningAt = dose.fajr - warningMinutes * minute;
    if (now < warningAt || now >= Math.min(dose.fajr, warningAt + lifetimeMs)) continue;
    const matches = warnings.get(dose.fajr) ?? [];
    matches.push(dose);
    warnings.set(dose.fajr, matches);
  }
  for (const [fajr, matches] of warnings) {
    const ids = await Promise.all(matches.map(({ line, time }) => doseOccurrenceId(line.id, time)));
    const doseIds = ids.filter((id) => !taken.has(id));
    if (doseIds.length) due.push({
      kind: 'suhoor-deadline', tag: 'suhoor-' + await doseOccurrenceId(plan.id, fajr),
      minutes: Math.ceil((fajr - now) / minute),
      expiresAt: Math.min(fajr, fajr - warningMinutes * minute + lifetimeMs), doseIds,
    });
  }
  return due.filter((reminder) => reminder.kind !== 'dose' || !taken.has(reminder.tag));
}

export async function sendDueNotifications(
  reminders: readonly Reminder[],
  delivery: { claim: (reminder: Reminder) => Promise<boolean>; send: (reminder: Reminder) => Promise<void> },
) {
  for (const reminder of reminders) {
    if (await delivery.claim(reminder)) await delivery.send(reminder);
  }
}
