import { topics, type AlertLevel, type EventType } from '../contracts';
import { doseOccurrenceId } from '../notifications/schedule';
import type { PatientPlan } from '../patient-plan/model';
import { buildPatientDay } from '../patient-plan/schedule';

export function alertRouting(type: EventType | 'alarmingSymptom') {
  const level = type === 'alarmingSymptom' ? 'red' : topics.events.levels.value[type];
  return level === 'red'
    ? { level, immediate: ['patient', 'caregiver', 'pharmacist'], summary: [] }
    : { level, immediate: ['patient', 'caregiver'], summary: ['pharmacist'] };
}

export function monitorLight(alerts: readonly { level: AlertLevel; status: 'open' | 'closed' }[]) {
  const open = new Set(alerts.filter(({ status }) => status === 'open').map(({ level }) => level));
  return topics.events.trafficLight.value.priority.find((level) => open.has(level)) ?? topics.events.trafficLight.value.fallback;
}

export async function closedDoseWindows(city: string, plan: PatientPlan, accepted: number, now: number, ended = now) {
  const day = buildPatientDay(city, [plan], new Date(now));
  const duration = topics.slots.ordinaryDueMinutes.value * 60_000;
  return (await Promise.all((day?.doses ?? []).flatMap(({ line, time, fajr }) => {
    const end = line.slot === 'suhoor' && fajr !== null ? fajr : time + duration;
    if (time < accepted || end > Math.min(ended, now)) return [];
    return [doseOccurrenceId(line.id, time).then((id) => ({
      id, slot: line.slot, scheduledAt: new Date(time).toISOString(), closedAt: new Date(end).toISOString(),
    }))];
  })));
}
