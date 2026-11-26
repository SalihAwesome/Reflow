/** @vitest-environment jsdom */
import { render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import { PharmacyFigures } from '../components/ramadan/reports';
test('displays the approved plan count returned for the pharmacy', () => {
  render(<PharmacyFigures lang="en" metrics={{ approvedPlans: 2, averageReviewMinutes: null, handledAlerts: 0 }} />);
  expect(screen.getByText('Plans approved').nextElementSibling?.textContent).toBe('2');
});
