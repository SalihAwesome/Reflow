// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { PatientCountdown } from '../components/patient-plan/countdown';
import { DayView } from '../components/patient-plan/day-view';
import { demoDay } from '../lib/clock/handlers';
import { buildPatientDay, nextPatientDose, patientScheduleTime, type PatientPlan } from '../lib/patient-plan/schedule';

const date = vi.hoisted(() => new Date('2026-11-30T08:15:30.123Z'));
vi.mock('../components/patient-plan/runtime', () => ({ usePlanClock: () => ({ time: date, clockUnavailable: false }) }));

const id = '71000000-0000-4000-8000-000000000001';
const plan: PatientPlan = {
  id, version: 1, pharmacist: 'Demo pharmacist', scheduleKind: 'ramadan',
  lines: [{ id, medicineId: id, kind: 'scheduled', slot: 'iftar', timing: null,
    name: 'Metformin', quantity: 1, unit: 'tablet', photo: false }],
};

afterEach(cleanup);

test('maps an off-timetable demo instant to the demo day, preserving time of day', () => {
  const at = patientScheduleTime('Doha', plan, date, true);
  expect(at.toISOString()).toBe(demoDay.date + 'T08:15:30.123Z');
  const day = buildPatientDay('Doha', [plan], at);
  expect(day?.date).toBe(demoDay.date);
  expect(nextPatientDose(day, at)?.slot).toBe('iftar');
  expect(patientScheduleTime('Doha', plan, at, true)).toBe(at);
  expect(patientScheduleTime('Doha', plan, date, false)).toBe(date);
  expect(buildPatientDay('Doha', [plan], date)).toBeNull();
});

test.each([true, false])('countdown and day view use the correct date when fake is %s', (fake) => {
  render(<>
    <PatientCountdown active={plan} city="Doha" lang="en" fake={fake} />
    <DayView plan={plan} city="Doha" lang="en" fake={fake} />
  </>);
  const missing = screen.queryAllByText(/No timetable is available for today/);
  expect(missing).toHaveLength(fake ? 0 : 2);
  if (fake) {
    expect(within(screen.getByRole('region', { name: 'Next dose' })).getByText('Metformin')).toBeTruthy();
    expect(screen.getAllByText('Metformin')).toHaveLength(2);
  }
});

test('the next-dose card lists every medicine due at that time', () => {
  const names = ['Metformin', 'Gliclazide', 'Sitagliptin'];
  const lines = names.map((name, index) => ({ ...plan.lines[0], id: id.slice(0, -1) + (index + 2), name }));
  render(<PatientCountdown active={{ ...plan, lines }} city="Doha" lang="en" fake />);
  const card = screen.getByRole('region', { name: 'Next dose' });
  for (const name of names) expect(within(card).getByText(name)).toBeTruthy();
});

test('shows the reviewed Arabic countdown sentence with Arabic-Indic digits', () => {
  const { container } = render(<PatientCountdown active={plan} city="Doha" lang="ar" fake />);
  const countdown = container.querySelector('p.text-countdown');
  expect(countdown?.textContent).toMatch(/^بعد [٠-٩]+ س [٠-٩]+ د$/);
  expect(countdown?.querySelector('[aria-hidden="true"]')).toBeNull();
});

test('the home board lists later doses with their clock times after the lit one', () => {
  const night: PatientPlan['lines'][number] = { id: id.slice(0, -1) + '9', medicineId: id, kind: 'scheduled', slot: 'night',
    timing: null, name: 'Atorvastatin', quantity: 1, unit: 'tablet', photo: false };
  for (const lang of ['en', 'ar'] as const) {
    render(<PatientCountdown active={{ ...plan, lines: [plan.lines[0], night] }} city="Doha" lang={lang} fake />);
    const later = screen.getByRole('region', { name: lang === 'en' ? 'Later today' : 'لاحقًا اليوم' });
    expect(within(later).getByText('Atorvastatin')).toBeTruthy();
    expect(within(later).queryByText('Metformin')).toBeNull();
    expect(later.textContent).toMatch(lang === 'en' ? /\d{1,2}:\d{2}\s?PM/ : /[٠-٩]{1,2}:[٠-٩]{2} م/);
    cleanup();
  }
});
