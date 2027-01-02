import { act, render, screen, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { Shell } from '@/components/workspace/Shell';
import type { EntitlementSnapshot } from '@/lib/entitlement';
import { PLAN_CONFIG, PLAN_LIMITS, type PlanTier } from '@/lib/plans';
import { BillingClient } from '../billing-client';

const snapshot = (tier: PlanTier, more: Partial<EntitlementSnapshot> = {}): EntitlementSnapshot => ({
  tier, isAdmin: false, found: true, creditsBalance: 342, creditsResetAt: new Date(Date.now() + 12 * 864e5).toISOString(), planStatus: tier === 'free' ? 'none' : 'active',
  ultraEndedAt: null, billingPeriod: tier === 'free' ? null : 'monthly', whopCustomerId: null, allowedModes: ['quick'], limits: PLAN_LIMITS[tier], checkedAt: '', ...more,
});
async function open(plan: EntitlementSnapshot | null, status?: string) {
  await act(async () => { render(<Shell userId="u1" sidebar={Promise.resolve(null)}><BillingClient plan={Promise.resolve(plan)} status={status} /></Shell>); });
}
const main = () => within(screen.getByRole('main'));
const row = (name: string) => within(main().getByRole('rowheader', { name }).closest('tr')!).getAllByRole('cell').map((c) => c.textContent);
const n = (value: number | 'unlimited') => (value === 'unlimited' ? 'Unlimited' : value.toLocaleString('en'));
const all = Object.values(PLAN_CONFIG);

it('the numbers of the table are those of PLAN_CONFIG, and history is what is really kept', async () => {
  await open(snapshot('plus'));
  expect(row('Credits a month')).toEqual(all.map((p) => n(p.monthlyCredits)));
  expect(row('Saved prompts')).toEqual(all.map((p) => n(p.savedPrompts)));
  expect(row('Context notes')).toEqual(all.map((p) => n(p.contextBlocks)));
  expect(row('AI modes')).toEqual(['Quick, Advanced', 'Quick, Advanced', 'Quick, Advanced, Max']);
  expect(row('History')).toEqual(['180 days', '180 days', '365 days']);
  expect(row('Score charts')).toEqual(['No', 'Yes', 'Yes']);
  for (const p of all) expect(main().getByRole('columnheader', { name: new RegExp(`^${p.name}.*\\$${p.price}`) })).toBeInTheDocument();
});

it.each([['free', { 'Get Plus': '/upgrade?tier=plus', 'Get Ultra': '/upgrade?tier=max' }], ['plus', { 'Get Ultra': '/upgrade?tier=max' }], ['max', { 'Change to Plus': '/upgrade?tier=plus' }]] as [PlanTier, Record<string, string>][])('%s reaches the payment of the other plans', async (tier, links) => {
  await open(snapshot(tier));
  for (const [name, href] of Object.entries(links)) expect(main().getByRole('link', { name })).toHaveAttribute('href', href);
  expect(main().getAllByRole('link').filter((a) => a.getAttribute('href')!.startsWith('/upgrade'))).toHaveLength(Object.keys(links).length);
  expect(main().getByText('Your plan')).toBeInTheDocument();
  expect(main().getAllByRole('link').filter((a) => a.classList.contains('cta')).length).toBeLessThanOrEqual(1);
});

it('the yearly prices, what credits do, and what every plan has', async () => {
  await open(snapshot('free'));
  expect(all.map((p) => p.priceYear)).toEqual([0, 100, 250]);
  expect(main().getByRole('columnheader', { name: /^Plus/ })).toHaveTextContent('Plus $10 a month, or $100 a year');
  expect(main().getByRole('columnheader', { name: /^Ultra/ })).toHaveTextContent('Ultra $25 a month, or $250 a year');
  expect(main().getByRole('columnheader', { name: /^Free/ })).not.toHaveTextContent('year');
  expect(main().getByText(/^1 credit is one Quick upgrade/)).toHaveTextContent('Advanced uses 5, Max uses 10. Unused credits do not carry over to the next month.');
  expect(main().getByText(/^Every plan includes/)).toHaveTextContent('Every plan includes projects, reply checking, saving from any website, finding notes and continuing in another AI, with no limit.');
});

it.each([
  ['plus', 'monthly', '$10 a month'], ['plus', 'annual', '$100 a year'], ['max', 'monthly', '$25 a month'], ['max', 'annual', '$250 a year'],
  ['plus', null, '$10 a month'], ['free', 'annual', 'No payment'], // a plan that ended keeps the period it had
] as [PlanTier, EntitlementSnapshot['billingPeriod'], string][])('the card of %s, paid %s, says %s', async (tier, billingPeriod, text) => {
  await open(snapshot(tier, { billingPeriod }));
  expect(main().getAllByRole('heading', { level: 2 })[0].nextElementSibling).toHaveTextContent(new RegExp(`^${text.replace('$', '\\$')}$`));
});

it('payment method and invoices open Whop, for those who pay there', async () => {
  await open(snapshot('plus'));
  expect(main().getByRole('link', { name: /Payment method and invoices/ })).toHaveAttribute('href', '/dashboard/billing/manage');
  expect(main().getByRole('link', { name: 'Cancel in Whop' })).toHaveAttribute('href', '/dashboard/billing/manage');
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
