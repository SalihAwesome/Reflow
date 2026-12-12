'use client';

import { CalendarDays } from 'lucide-react';
import type { PatientPlan } from '../../lib/patient-plan/model';
import { patientScheduleTime } from '../../lib/patient-plan/schedule';
import type { ShellLanguage } from '../../lib/shell/routes';
import { usePlanClock } from './runtime';

// The date the schedule on this page is for. A demo plan can use a timetable day other than today.
export function ScheduleDate({ plan, city, fake, lang }: { plan: PatientPlan; city: string; fake: boolean; lang: ShellLanguage }) {
  const { time } = usePlanClock();
  const format = new Intl.DateTimeFormat(lang === 'ar' ? 'ar-QA-u-nu-arab' : 'en-GB', {
    weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Qatar',
  });
  return <p className="flex min-h-7 items-center gap-2">
    {time && <>
      <CalendarDays size={20} aria-hidden="true" className="shrink-0 text-brand" />
      {format.format(patientScheduleTime(city, plan, time, fake))}
    </>}
  </p>;
}
