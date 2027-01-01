import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { BillingPeriod } from '../BillingPeriod';

it('a month shows its price and leads to the year', () => {
  render(<BillingPeriod tier="plus" period="monthly" />);
  expect(screen.getByText('$10 a month')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Pay $100 a year instead' })).toHaveAttribute('href', '/upgrade?tier=plus&period=annual');
});

it('a year shows its price and leads back to the month', () => {
  render(<BillingPeriod tier="max" period="annual" />);
  expect(screen.getByText('$250 a year')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Pay $25 a month instead' })).toHaveAttribute('href', '/upgrade?tier=max&period=monthly');
});

it('an unknown plan shows nothing', () => {
  const { container } = render(<BillingPeriod tier="gold" period="annual" />);
  expect(container).toBeEmptyDOMElement();
});
