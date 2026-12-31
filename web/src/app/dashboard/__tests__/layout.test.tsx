import { act, fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { router } from '@/components/workspace/test/next-navigation';
import { who } from '@/components/workspace/test/clerk';
import DashboardLayout from '../layout';

vi.mock('@/lib/sidebar-data', () => ({ getSidebarData: async () => null }));
vi.mock('@/lib/supabase/client', () => {
  const channel = { on: () => channel, subscribe: () => channel, unsubscribe: () => {} };
  const client = () => ({ channel: () => channel });
  return { createClerkSupabaseClient: client, createFreshTokenClient: client };
});
const page = () => DashboardLayout({ children: <input aria-label="Words" /> });

it('nothing of the page stays when somebody else signs in', async () => {
  const first = await page();
  let view!: ReturnType<typeof render>;
  await act(async () => { view = render(first); });
  fireEvent.change(screen.getByLabelText('Words'), { target: { value: 'secret of u1' } });
  const same = await page();
  await act(async () => { view.rerender(same); });
  expect(screen.getByLabelText('Words')).toHaveValue('secret of u1');
  who.userId = 'u2';
  const other = await page();
  await act(async () => { view.rerender(other); });
  expect(screen.getByLabelText('Words')).toHaveValue('');
});

it('coming back to the window asks for news, because a deletion elsewhere may not have been told', async () => {
  const drawn = await page();
  await act(async () => { render(drawn); });
  router.refresh.mockClear();
  await act(async () => { window.dispatchEvent(new Event('focus')); });
  expect(router.refresh).toHaveBeenCalledTimes(1);
});
