// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import ConsolePage from '../app/[lang]/console/page';

const { loadConsole } = vi.hoisted(() => ({ loadConsole: vi.fn() }));
vi.mock('../lib/clock/demo-account', () => ({ demoSignInEnabled: () => false }));
vi.mock('../lib/console-review/server', () => ({ loadConsole }));
vi.mock('../lib/console-review/actions', () => ({
  editReview: vi.fn(), approveReview: vi.fn(), signInPharmacist: vi.fn(),
}));

afterEach(cleanup);

const caseId = '71000000-0000-4000-8000-000000000009';
const staff = { id: '71000000-0000-4000-8000-000000000001', name: 'Demo Pharmacist', licence: 'demo-licence' };
const queue = [{ id: caseId, name: 'Abu Khalid', fake: true, category: 'high', score: 7,
  redFlags: [], unconfirmed: false, status: 'draft' }];
const params = Promise.resolve({ lang: 'en' });

test('shows the submitted patient case in the pharmacist review queue', async () => {
  loadConsole.mockResolvedValue({ kind: 'ready', staff, queue, detail: null });
  render(await ConsolePage({ params, searchParams: Promise.resolve({}) }));
  expect(screen.getByRole('link', { name: /Abu Khalid/ }).getAttribute('href')).toBe('/console?case=' + caseId);
  expect(screen.getByText('High risk')).toBeTruthy();
});

const medicine = { id: '71000000-0000-4000-8000-000000000003', name: 'Levodopa', productId: 'levodopa',
  strength: null, form: null, frequency: null, confirmed: true, photo: 'removed', source: null };
const detail = {
  id: caseId, patientName: 'Abu Khalid', fake: true, category: 'high', score: 7,
  redFlags: [], factors: [], riskReason: null, version: { id: caseId, status: 'draft' },
  medicines: [medicine], lines: [], edits: [], issues: [], approvable: false, needsFastingSignOff: false,
  missingContext: false, photoCleanup: false,
};

test.each(['waiting-for-prescriber', 'unsigned-rule'] as const)('holds approval for %s', async (code) => {
  loadConsole.mockResolvedValue({ kind: 'ready', staff, queue, detail: {
    ...detail, fake: code !== 'unsigned-rule', issues: [{ code, severity: 'block' }],
  } });
  render(await ConsolePage({ params, searchParams: Promise.resolve({ case: caseId }) }));
  expect(screen.getByRole('button', { name: 'Approve plan' })).toHaveProperty('disabled', true);
  expect(screen.getByText('Photo deleted after approval')).toBeTruthy();
});

test('a low-score red-flag draft displays the fasting advice beside its score', async () => {
  loadConsole.mockResolvedValue({ kind: 'ready', staff, queue, detail: {
    ...detail, category: 'low', score: 0, redFlags: ['hypoglycemia'],
    needsFastingSignOff: true,
  } });
  render(await ConsolePage({ params, searchParams: Promise.resolve({ case: caseId }) }));
  expect(screen.getByText('Fasting not advised. Pharmacist decides.')).toBeTruthy();
  expect(screen.getByText('Low risk')).toBeTruthy();
});
