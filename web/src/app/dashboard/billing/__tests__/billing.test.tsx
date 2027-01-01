import { act, render, screen, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { Shell } from '@/components/workspace/Shell';
import type { EntitlementSnapshot } from '@/lib/entitlement';
import { PLAN_CONFIG, PLAN_LIMITS, type PlanTier } from '@/lib/plans';
import { BillingClient } from '../billing-client';

const snapshot = (tier: PlanTier, more: Partial<EntitlementSnapshot> = {}): EntitlementSnapshot => ({
  tier, isAdmin: false, found: true, creditsBalance: 342, creditsResetAt: new Date(Date.now() + 12 * 864e5).toISOString(), planStatus: tier === 'free' ? 'none' : 'active',
  ultraEndedAt: null, whopCustomerId: null, allowedModes: ['quick'], limits: PLAN_LIMITS[tier], checkedAt: '', ...more,
});
async function open(plan: EntitlementSnapshot | null, status?: string) {
  await act(async () => { render(<Shell userId="u1" sidebar={Promise.resolve(null)}><BillingClient plan={Promise.resolve(plan)} status={status} /></Shell>); });
}
const main = () => within(screen.getByRole('main'));
const row = (name: string) => within(main().getByRole('rowheader', { name }).closest('tr')!).getAllByRole('cell').map((c) => c.textContent);
const n = (value: number | 'unlimited') => (value === 'unlimited' ? 'No limit' : value.toLocaleString('en'));
const all = Object.values(PLAN_CONFIG);

it('the numbers of the table are those of PLAN_CONFIG, and history is what is really kept', async () => {
  await open(snapshot('plus'));
  expect(row('Credits a month')).toEqual(all.map((p) => n(p.monthlyCredits)));
  expect(row('Saved prompts')).toEqual(all.map((p) => n(p.savedPrompts)));
  expect(row('Context notes')).toEqual(all.map((p) => n(p.contextBlocks)));
  expect(row('AI modes')).toEqual(['Quick, Advanced', 'Quick, Advanced', 'Quick, Advanced, Max']);
  expect(row('History')).toEqual(['180 days', '180 days', '365 days']);
  for (const p of all) expect(main().getByRole('columnheader', { name: new RegExp(`^${p.name}.*\\$${p.price}`) })).toBeInTheDocument();
});

it.each([['free', { 'Get Plus': '/upgrade?tier=plus', 'Get Ultra': '/upgrade?tier=max' }], ['plus', { 'Get Ultra': '/upgrade?tier=max' }], ['max', { 'Change to Plus': '/upgrade?tier=plus' }]] as [PlanTier, Record<string, string>][])('%s reaches the payment of the other plans', async (tier, links) => {
  await open(snapshot(tier));
  for (const [name, href] of Object.entries(links)) expect(main().getByRole('link', { name })).toHaveAttribute('href', href);
  expect(main().getAllByRole('link').filter((a) => a.getAttribute('href')!.startsWith('/upgrade'))).toHaveLength(Object.keys(links).length);
  expect(main().getByText('Your plan')).toBeInTheDocument();
  expect(main().getAllByRole('link').filter((a) => a.classList.contains('cta')).length).toBeLessThanOrEqual(1);
});

it('payment method and invoices open Whop, for those who pay there', async () => {
  await open(snapshot('plus'));
  expect(main().getByRole('link', { name: /Payment method and invoices/ })).toHaveAttribute('href', 'https://whop.com/hub');
});

it('Free has no invoices to open', async () => {
  await open(snapshot('free'));
  expect(main().queryByRole('link', { name: /Payment method/ })).toBeNull();
});

it.each([['succeeded', /^Payment received/], ['processing', /still processing/], ['failed', /didn't go through/], ['canceled', /Checkout was canceled/]])('says what became of a payment: %s', async (status, text) => {
  await open(snapshot('free'), status);
  expect(main().getByText(text)).toBeInTheDocument();
});

it('any other status says nothing', async () => {
  await open(snapshot('free'), '<b>constructor</b>');
  expect(main().queryByRole('status')).toBeNull();
});

it('after Ultra it says until when the older upgrades stay', async () => {
  await open(snapshot('free', { ultraEndedAt: new Date(Date.now() - 10 * 864e5).toISOString() }));
  expect(main().getByText(/^Your Ultra plan has ended/)).toBeInTheDocument();
});

it('a plan that could not be read is no Free plan', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  await open(snapshot('free', { found: false }));
  expect(main().getByText('Couldn’t load your plan')).toBeInTheDocument();
  expect(main().queryByText('Your plan')).toBeNull();
  expect(main().getByRole('link', { name: 'Get Plus' })).toBeInTheDocument();
});

it('an admin buys nothing', async () => {
  await open(snapshot('free', { isAdmin: true }));
  expect(main().getByText('Unlimited credits')).toBeInTheDocument();
  expect(main().queryAllByRole('link', { name: /^(Get|Change)/ })).toHaveLength(0);
});
