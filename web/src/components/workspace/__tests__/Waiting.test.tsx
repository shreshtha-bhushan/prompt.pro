import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { LogoWait } from '@/components/logo/LogoWait';
import { Waiting } from '../Waiting';

vi.mock('../data', () => ({ useNumbersLater: () => ({ projects: [{ id: '5', name: 'Harbor Studio' }] }) }));
const at = vi.hoisted(() => ({ path: '/dashboard', query: '' }));
vi.mock('next/navigation', () => ({ usePathname: () => at.path, useSearchParams: () => new URLSearchParams(at.query), useRouter: () => ({ push() {}, replace() {} }) }));

it.each([
  ['/dashboard', '', 'home', null],
  ['/dashboard/optimization', '', 'studio', 'Studio'],
  ['/dashboard/history', 'id=1', 'list', 'History'],
  ['/dashboard/library', '', 'list', 'Library'],
  ['/dashboard/library', 'project=5', 'list', 'Harbor Studio'],
  ['/dashboard/library', 'project=general', 'list', 'General'],
  ['/dashboard/library', 'project=new-elsewhere', 'list', 'Library'],
  ['/dashboard/analytics', '', 'analytics', 'Analytics'],
  ['/dashboard/settings', '', 'plain', 'Settings'],
  ['/dashboard/billing', '', 'plain', 'Plans and Billing'],
])('%s?%s waits with its own outline and name', (path, query, look, title) => {
  Object.assign(at, { path, query });
  render(<Waiting />);
  const outline = screen.getAllByRole('status', { name: 'Loading' })[0];
  expect(outline).toHaveAttribute('data-look', look);
  expect(outline.querySelectorAll('.bone').length).toBeGreaterThan(3);
  if (title) expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(title);
  else expect(screen.queryByRole('heading')).toBeNull();
});

it('the star says what is happening, in words only where asked', () => {
  const { rerender } = render(<LogoWait />);
  expect(screen.getByRole('status', { name: 'Opening PromptPro' })).toHaveTextContent('');
  rerender(<LogoWait says="Signing out" told />);
  expect(screen.getByRole('status', { name: 'Signing out' })).toHaveTextContent('Signing out');
});
