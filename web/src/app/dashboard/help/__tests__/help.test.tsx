import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { expect, it } from 'vitest';
import { Shell } from '@/components/workspace/Shell';
import { HelpClient } from '../help-client';

const main = () => within(screen.getByRole('main'));
const open = () => act(async () => { render(<Shell userId="u1" sidebar={Promise.resolve(null)}><HelpClient /></Shell>); });
const find = (value: string) => fireEvent.change(main().getByRole('searchbox'), { target: { value } });

it('has the shortcuts and links to the pages', async () => {
  await open();
  expect(main().getByText('Search everything')).toBeInTheDocument();
  expect(main().getByText('Ctrl K')).toBeInTheDocument();
  expect(main().getByRole('link', { name: /Plans and Billing/ })).toHaveAttribute('href', '/dashboard/billing');
  expect(main().queryByText(/Write to us/)).toBeNull();
});
it('finds one of them', async () => {
  await open();
  find('sidebar');
  expect(main().getByText('Hide or show the sidebar')).toBeInTheDocument();
  expect(main().queryByText('Search everything')).toBeNull();
  expect(main().queryByRole('heading', { name: 'Pages' })).toBeNull();
});
it('without a result it offers Clear', async () => {
  await open();
  find('zebra');
  expect(main().getByText('Nothing found')).toBeInTheDocument();
  fireEvent.click(main().getByRole('button', { name: 'Clear search' }));
  expect(main().getByRole('searchbox')).toHaveValue('');
  expect(main().getByText('Search everything')).toBeInTheDocument();
});
