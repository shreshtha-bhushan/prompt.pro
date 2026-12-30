import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Shell } from '@/components/workspace/Shell';
import { go } from '@/components/workspace/test/next-navigation';
import type { AnalyticsData } from '@/lib/analytics';
import { AnalyticsDashboard } from '../analytics-dashboard';

const NOW = new Date(2026, 11, 28, 15).getTime();
const DAY = 864e5;
const fact = (days: number, more = {}) => ({ at: NOW - days * DAY, site: 'ChatGPT', strategy: 'enhance', before: 40, after: 80, ...more });
const DATA: AnalyticsData = { facts: [fact(0), fact(0, { site: 'Studio', strategy: 'role' }), fact(2), fact(9)], complete: true, charges: [{ day: '2026-12-28', mode: 'quick', credits: 1, runs: 1 }, { day: '2026-12-28', mode: 'advanced', credits: 5, runs: 1 }, { day: '2026-12-26', mode: 'quick', credits: 1, runs: 1 }], tier: 'plus', isAdmin: false, kept: 180 };
const later = (ms = 1) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
async function open(data: AnalyticsData | null = DATA, address = '/dashboard/analytics') {
  go(address);
  await act(async () => { render(<Shell userId="u1" sidebar={Promise.resolve(null)}><AnalyticsDashboard initial={Promise.resolve(data)} /></Shell>); });
  await later();
}
const main = () => within(screen.getByRole('main'));
const range = async (name: string) => { fireEvent.click(main().getByRole('radio', { name })); await later(); };
const card = (name: string | RegExp) => within(main().getByRole('region', { name }));
const figure = (name: string) => main().getByText(name).closest('div')!;

beforeEach(() => { vi.useFakeTimers({ now: NOW }); vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 503 }))); });
afterEach(async () => { await later(3000); });

it('shows four figures, and another range asks no server', async () => {
  await open();
  await range('7 days');
  expect(figure('Upgrades')).toHaveTextContent('3');
  expect(figure('Credits')).toHaveTextContent('7');
  expect(figure('Average score')).toHaveTextContent('40 to 80');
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
  expect(main().getByRole('switch', { name: /Compare/ })).toHaveAttribute('aria-checked', 'true');
  await range('7 days');
  expect(figure('Upgrades')).toHaveTextContent('1 before, +200%');
});

it('Compare is off where the time before was deleted, and says so', async () => {
  await open(DATA, '/dashboard/analytics?view=trends');
  await range('1 year');
  expect(main().getByRole('switch', { name: 'No earlier period kept' })).toBeDisabled();
  expect(main().getByText('Upgrades are kept for 180 days.')).toBeInTheDocument();
});

it('the table has the numbers of the bars, and arrow keys move between bars', async () => {
  await open();
  await range('7 days');
  const chart = card('Upgrades by day');
  const bars = chart.getAllByRole('img').map((b) => b.getAttribute('aria-label'));
  expect(bars.at(-1)).toBe('Mon 28 Dec: 2 upgrades');
  const last = chart.getAllByRole('img').at(-1)!;
  last.focus();
  fireEvent.keyDown(last, { key: 'ArrowLeft' });
  expect(document.activeElement).toHaveAttribute('aria-label', 'Sun 27 Dec: 0 upgrades');
  fireEvent.click(chart.getByRole('button', { name: 'Table' }));
  const rows = chart.getAllByRole('row').slice(1).map((r) => `${within(r).getByRole('rowheader').textContent}: ${within(r).getByRole('cell').textContent}`);
  expect(rows).toEqual(bars.map((b) => b!.replace(/ upgrades?$/, '')));
});

it('one upgrade with a score draws a dot', async () => {
  await open({ ...DATA, facts: [fact(1)] });
  expect(card('Prompt score').getByRole('img', { name: 'Sun 27 Dec: 40 before, 80 after' })).toBeInTheDocument();
  expect(main().getByRole('region', { name: 'Prompt score' }).querySelectorAll('circle')).toHaveLength(2);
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
