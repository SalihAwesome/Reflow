/** @vitest-environment jsdom */
import { render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { PharmacyFigures } from '../components/ramadan/reports';
import { NormalScheduleForm } from '../components/ramadan/switch-back';
import { drugCatalog } from '../lib/contracts/drugs';
import { approveNormalSchedule } from '../lib/ramadan/actions';
import { loadRamadanReports } from '../lib/ramadan/server';

const { database } = vi.hoisted(() => ({ database: vi.fn() }));
vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../lib/supabase/session', () => ({ readSupabaseAccessToken: async () => 'test', requestSupabase: database }));

test('displays the approved plan count returned for the pharmacy', () => {
  render(<PharmacyFigures lang="en" metrics={{ approvedPlans: 2, averageReviewMinutes: null, handledAlerts: 0 }} />);
  expect(screen.getByText('Plans approved').nextElementSibling?.textContent).toBe('2');
});

test('normal times accept no half dose of a medicine that must not be split', async () => {
  const id = '26000000-0000-4000-8000-000000000003';
  const medicine = { id, frequency: 1, unit: 'prescribed-dose', requiresPrescriber: false, draftRule: false };
  database.mockResolvedValueOnce(Response.json({
    metrics: { approvedPlans: 1, averageReviewMinutes: null, handledAlerts: 0 },
    patients: [{ id, name: 'Test', firstDay: '2027-02-08', lastDay: '2027-03-08', fake: true,
      summary: { taken: 0, notTaken: 0, alerts: 0 }, versionId: id, medicines: [
        { ...medicine, productId: 'gliclazide-mr', name: 'Gliclazide' }, { ...medicine, productId: 'metformin', name: 'Metformin' },
      ] }],
  }));
  const reports = await loadRamadanReports();
  if (reports.kind !== 'ready') throw new Error('Missing reports');
  const [{ medicines }] = reports.patients;
  expect(medicines.map(({ wholeDoses }) => wholeDoses)).toEqual([true, false]);
  // approve_normal_schedule names the same medicines.
  expect(drugCatalog.drugs.filter(({ noSplit }) => noSplit).map(({ id }) => id)).toEqual(['gliclazide-mr']);
  render(<NormalScheduleForm lang="en" versionId={id} medicines={[medicines[0]]} />);
  expect(screen.getByRole('spinbutton').getAttribute('step')).toBe('1');

  const form = new FormData();
  form.set(id + '-time-0', '08:00');
  form.set(id + '-quantity-0', '0.5');
  database.mockReset().mockImplementation(async () => Response.json(id));
  expect(await approveNormalSchedule(id, [medicines[0]], 'idle', form)).toBe('invalid');
  expect(database).not.toHaveBeenCalled();
  expect(await approveNormalSchedule(id, [medicines[1]], 'idle', form)).toBe('approved');
});
