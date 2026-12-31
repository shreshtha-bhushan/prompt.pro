import { act, render } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { DashboardSync } from '../../dashboard-sync';
import { router } from '../test/next-navigation';

vi.mock('@/lib/supabase/client', () => ({ createClerkSupabaseClient: () => ({ channel: () => { const c = { on: () => c, subscribe: () => c, unsubscribe() {} }; return c; } }) }));

it('many changes at once ask for new data at most once a second, and the last one is never missed', async () => {
  vi.useFakeTimers();
  router.refresh.mockClear();
  await act(async () => { render(<DashboardSync userId="u1" />); });
  const change = (type = 'HISTORY_UPDATED') => window.dispatchEvent(new MessageEvent('message', { data: { type }, source: window, origin: location.origin }));
  for (let i = 0; i < 5; i++) change();
  expect(router.refresh).toHaveBeenCalledTimes(1);
  await act(async () => { vi.advanceTimersByTime(1000); });
  expect(router.refresh).toHaveBeenCalledTimes(2);
  await act(async () => { vi.advanceTimersByTime(5000); });
  expect(router.refresh).toHaveBeenCalledTimes(2);
  change('SOMETHING_ELSE');
  expect(router.refresh).toHaveBeenCalledTimes(2);
  change();
  expect(router.refresh).toHaveBeenCalledTimes(3);
});
