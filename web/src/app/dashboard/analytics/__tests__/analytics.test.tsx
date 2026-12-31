import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Shell } from '@/components/workspace/Shell';
import { go, router } from '@/components/workspace/test/next-navigation';
import type { AnalyticsData } from '@/lib/analytics';
import { AnalyticsDashboard } from '../analytics-dashboard';

const NOW = new Date(2026, 11, 28, 15).getTime();
const DAY = 864e5;
const fact = (days: number, more = {}) => ({ at: NOW - days * DAY, site: 'ChatGPT', strategy: 'enhance', before: 40, after: 80, ...more });
const DATA: AnalyticsData = { facts: [fact(0), fact(0, { site: 'Studio', strategy: 'role' }), fact(2), fact(9)], complete: true, charges: [{ day: '2026-12-28', mode: 'quick', credits: 1, runs: 1 }, { day: '2026-12-28', mode: 'advanced', credits: 5, runs: 1 }, { day: '2026-12-26', mode: 'quick', credits: 1, runs: 1 }], tier: 'plus', isAdmin: false, kept: 180 };
const later = (ms = 1) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
async function open(data: AnalyticsData | null = DATA, address = '/dashboard/analytics', account: object | null = null) {
  go(address);
  await act(async () => { render(<Shell userId="u1" sidebar={Promise.resolve(account as never)}><AnalyticsDashboard initial={Promise.resolve(data)} /></Shell>); });
  await later();
}
const main = () => within(screen.getByRole('main'));
const range = async (name: string) => { fireEvent.click(main().getByRole('radio', { name })); await later(); };
const card = (name: string | RegExp) => within(main().getByRole('region', { name }));
const figure = (name: string) => main().getByText(name, { selector: '.hd' }).closest('div')!;

beforeEach(() => { vi.useFakeTimers({ now: NOW }); vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 503 }))); });
afterEach(async () => { await later(3000); });

it('shows four figures, and another range asks no server', async () => {
  await open();
  await range('7 days');
  expect(figure('Upgrades')).toHaveTextContent('3');
  expect(figure('Credits')).toHaveTextContent('7');
  expect(figure('Average score')).toHaveTextContent('80 from 40');
  expect(figure('Active days')).toHaveTextContent('2 of 7');
  expect(fetch).not.toHaveBeenCalled();
});

it('credits without the ledger are called estimated, and there is no chart of modes', async () => {
  await open({ ...DATA, charges: null });
  expect(main().getByText('Credits, estimated')).toBeInTheDocument();
  expect(main().queryByRole('region', { name: 'Modes' })).toBeNull();
});

it('credits from the ledger are not', async () => {
  await open();
  expect(main().queryByText(/estimated/)).toBeNull();
  expect(card('Modes').getByText('Advanced')).toBeInTheDocument();
});

it('?view=trends opens with Compare on', async () => {
  await open(DATA, '/dashboard/analytics?view=trends');
  expect(main().getByRole('switch', { name: 'Show the 30 days before' })).toHaveAttribute('aria-checked', 'true');
  await range('7 days');
  expect(figure('Upgrades')).toHaveTextContent('Upgrades+200%31 before');
});

it('Compare is off where the time before was deleted, and says so', async () => {
  await open(DATA, '/dashboard/analytics?view=trends');
  await range('1 year');
  expect(main().getByRole('switch', { name: 'No earlier period kept' })).toBeDisabled();
  expect(main().getByText('Upgrades are kept for 180 days.')).toBeInTheDocument();
});

it('the table has every day, and with the period before beside it', async () => {
  await open(DATA, '/dashboard/analytics?view=trends');
  await range('7 days');
  const chart = card('Upgrades by day');
  fireEvent.click(chart.getByRole('button', { name: 'Table' }));
  const rows = chart.getAllByRole('row').map((r) => [...r.children].map((cell) => cell.textContent).join(' | '));
  expect(rows).toEqual(['Date | This period | Before', 'Tue 22 Dec | 0 | 0', 'Wed 23 Dec | 0 | 0', 'Thu 24 Dec | 0 | 0', 'Fri 25 Dec | 0 | 0', 'Sat 26 Dec | 1 | 1', 'Sun 27 Dec | 0 | 0', 'Mon 28 Dec | 2 | 0']);
  expect(chart.getByText('Most on Mon 28 Dec: 2')).toBeInTheDocument();
});

it('the score says how much it rose, and its table only has days with one', async () => {
  await open({ ...DATA, facts: [fact(1)] });
  const chart = card('Prompt score');
  expect(chart.getByText('+40 points on average')).toBeInTheDocument();
  fireEvent.click(chart.getByRole('button', { name: 'Table' }));
  expect(chart.getAllByRole('row').map((r) => r.textContent)).toEqual(['DateBeforeAfter', 'Sun 27 Dec4080']);
});

it('the large chart can show credits, also in its table and beside the period before', async () => {
  await open(DATA, '/dashboard/analytics?view=trends');
  await range('7 days');
  fireEvent.click(card('Upgrades by day').getByRole('radio', { name: 'Credits' })); await later();
  const chart = card('Credits by day');
  expect(chart.getByText('Most on Mon 28 Dec: 6')).toBeInTheDocument();
  fireEvent.click(chart.getByRole('button', { name: 'Table' }));
  expect(chart.getAllByRole('row').at(-1)).toHaveTextContent('Mon 28 Dec60');
});

it('says which modes the plan does not have, and what each costs', async () => {
  await open();
  const rows = card('Modes').getAllByRole('listitem').map((r) => r.textContent);
  expect(rows).toEqual(['⚡Quick1 credit267%', '🚀Advanced5 credits133%', '👑Max10 creditsUltra00%']);
});

it('a day of the year opens History on that day', async () => {
  await open();
  const year = card('Your year');
  expect(year.getByText(/upgrades in 180 days/)).toHaveTextContent('4 upgrades');
  fireEvent.click(year.getByRole('button', { name: 'Monday 28 December, 2 upgrades' }));
  expect(router.push).toHaveBeenCalledWith('/dashboard/history?day=2026-12-28');
});

it('credits: what is left, and how long it lasts', async () => {
  const account = { name: 'Asha', planTier: 'plus', planStatus: 'active', isAdmin: false, creditsBalance: 60, monthlyCredits: 500, creditsResetAt: new Date(NOW + 20 * DAY).toISOString() };
  await open({ ...DATA, charges: [{ day: '2026-12-28', mode: 'max', credits: 100, runs: 10 }, { day: '2026-12-19', mode: 'max', credits: 100, runs: 10 }] }, undefined, account);
  const mine = card('Your credits');
  expect(mine.getByText('about 20 credits')).toBeInTheDocument();
  expect(mine.getByText(/At this pace they last until 31 Dec/)).toBeInTheDocument();
  expect(mine.getByText(/Resets in 20 days/)).toBeInTheDocument();
});

it('says what stands out', async () => {
  await open();
  expect(card('In short').getAllByRole('listitem').map((r) => r.textContent)).toEqual(['You upgrade most in ChatGPT: 75% of all.', 'A prompt gains 40 points on average, from 40 to 80.']);
});

it('Free sees what the scores need', async () => {
  await open({ ...DATA, tier: 'free', facts: DATA.facts.map(({ at, site, strategy }) => ({ at, site, strategy })) });
  expect(card('Prompt score').getByText(/Included in Plus and Ultra/)).toBeInTheDocument();
  expect(main().queryByText('Average score')).toBeNull();
});

it('says when only the newest 10,000 are counted', async () => {
  await open({ ...DATA, complete: false });
  await range('1 year');
  expect(main().getByText(/Only your newest 10,000 upgrades are counted/)).toBeInTheDocument();
});

it('nothing yet, and nothing in this period, are different', async () => {
  await open({ ...DATA, facts: [fact(60)], charges: [] });
  expect(main().getByText('No upgrades in this period')).toBeInTheDocument();
});

it('what could not be read is an error with another try', async () => {
  await open(null);
  expect(main().getByText('Couldn’t load your numbers')).toBeInTheDocument();
  vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify(DATA)));
  fireEvent.click(main().getByRole('button', { name: 'Try again' }));
  await later();
  expect(figure('Upgrades')).toHaveTextContent('4');
});
