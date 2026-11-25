// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { AlertInbox } from '../components/monitoring/panels';
vi.mock('../components/monitoring/actions', () => ({ AlertAction: () => null, OpenPlan: () => null }));
afterEach(cleanup);

test.each(['glucoseOutOfRange', 'alarmingSymptom', 'breakFastOutOfRange', 'breakFastNoReading'] as const)(
  '%s offers the break-fast screen directly in both languages', (type) => {
    for (const lang of ['en', 'ar'] as const) {
      render(<AlertInbox lang={lang} viewer={{
        id: '24000000-0000-4000-8000-000000000001', role: 'patient',
        alerts: [{
          id: '24000000-0000-4000-8000-000000000002', type, slot: null, level: 'red',
          status: 'open', simulated: false, acknowledged: false, patientName: null,
          occurredAt: '2027-02-10T15:00:00Z',
        }],
      }} />);
      expect(screen.getByRole('link').getAttribute('href')).toBe(
        lang === 'ar' ? '/ar/daily/break-fast' : '/daily/break-fast',
      );
      cleanup();
    }
  },
);
