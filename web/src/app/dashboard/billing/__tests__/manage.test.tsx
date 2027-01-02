import { NextRequest } from 'next/server';
import { expect, it, vi } from 'vitest';

const { auth, eq, retrieve } = vi.hoisted(() => ({ auth: vi.fn(), eq: vi.fn(), retrieve: vi.fn() }));
vi.mock('@clerk/nextjs/server', () => ({ auth }));
vi.mock('@/lib/whop', () => ({ whop: { memberships: { retrieve } } }));
vi.mock('@/lib/supabase/admin', () => ({ getAdminClient: () => ({ from: () => ({ select: () => ({ eq }) }) }) }));

import { GET } from '../manage/route';

const open = () => GET(new NextRequest('https://app.promptpro.one/dashboard/billing/manage?membership=mem_other'));

it('sends a customer to their own membership, whatever the address says', async () => {
  auth.mockResolvedValue({ userId: 'u1' });
  eq.mockReturnValue({ maybeSingle: async () => ({ data: { whop_membership_id: 'mem_1' }, error: null }) });
  retrieve.mockResolvedValue({ manage_url: 'https://whop.com/billing/manage/mber_1/' });
  const answer = await open();
  expect(eq).toHaveBeenCalledWith('clerk_id', 'u1');
  expect(retrieve.mock.calls[0][0]).toBe('mem_1');
  expect(answer.headers.get('location')).toBe('https://whop.com/billing/manage/mber_1/');
  expect(answer.headers.get('cache-control')).toContain('no-store');
});

it('asks for the sign-in first', async () => {
  auth.mockResolvedValue({ userId: null });
  expect((await open()).headers.get('location')).toBe('https://app.promptpro.one/login');
});
