import 'server-only';

import { localDay, type HistoryDay } from '../daily-use/history';
import { loadPatientRecord } from '../daily-use/record';
import type { CaregiverContext } from './model';

type Patient = CaregiverContext['patients'][number];

// The record names each medicine with its strength, which the caregiver context leaves out. The date stops
// a page that stays open past midnight from showing yesterday's answers.
export async function sharedPatients(patients: readonly Patient[]) {
  return Promise.all(patients.map(async (patient) => {
    const loaded = patient.active ? await loadPatientRecord(patient.id, 1) : null;
    if (loaded?.kind !== 'ready') return { ...patient, today: null };
    const date = localDay(new Date(loaded.at), loaded.record.city);
    const plan = loaded.record.versions.find((version) => version.plan.id === patient.active?.id)?.plan;
    const doses: HistoryDay['doses'] = loaded.days.find((day) => day.date === date)?.doses ?? [];
    return { ...patient, active: plan ?? patient.active, today: { date, doses } };
  }));
}

export type SharedToday = NonNullable<Awaited<ReturnType<typeof sharedPatients>>[number]['today']>;
