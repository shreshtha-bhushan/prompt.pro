import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Shell } from '@/components/workspace/Shell';
import { go, router } from '@/components/workspace/test/next-navigation';
import type { Home } from '@/lib/dashboard/home';
import type { Upgrade } from '@/lib/dashboard/rows';
import type { SidebarData } from '@/lib/sidebar-data';
import { HomeClient } from '../home-client';

const server = vi.hoisted(() => ({ readHome: vi.fn(), timesSince: vi.fn() }));
vi.mock('@/lib/dashboard/home', async (real) => ({ ...(await real<object>()), readHome: server.readHome, timesSince: server.timesSince }));

const NOW = new Date(2026, 11, 28, 15).getTime();
const HOUR = 3600e3;
const upgrade = (n: number): Upgrade => ({ id: `r${n}`, site: 'chatgpt', strategy: 'enhance', original_prompt: `message ${n}`, upgraded_prompt: `better ${n}`, score_before: 40, score_after: 80, created_at: new Date(NOW - n * HOUR).toISOString() });
const HOME: Home = { recent: [upgrade(1), upgrade(2)], times: [NOW - HOUR, NOW - 2 * HOUR, NOW - 26 * HOUR], scores: [{ at: NOW - HOUR, before: 40, after: 80 }, { at: NOW - 26 * HOUR, before: 50, after: 90 }], notes: [{ id: 'n1', project_id: 'A' }, { id: 'n2', project_id: 'A' }, { id: 'n3', project_id: null }] };
const FRESH: Home = { recent: [], times: [], scores: [], notes: [] };
const DATA = { name: 'Asha Rao', planTier: 'plus', libraryCount: 9, generalNotes: 1, projects: [{ id: 'A', name: 'Acme', notes: 2 }] } as SidebarData;
const later = (ms = 1) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const page = (home: Promise<Home | null>, data: SidebarData | null) => <Shell userId="u1" sidebar={Promise.resolve(data)}><HomeClient first={home} /></Shell>;
async function open(home: Home | null = HOME, data: SidebarData | null = DATA) {
  go('/dashboard');
  await act(async () => { render(page(Promise.resolve(home), data)); });
  await later();
}
const main = () => within(screen.getByRole('main'));
beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  sessionStorage.clear(); localStorage.clear();
  router.push.mockClear();
  server.readHome.mockReset().mockResolvedValue(null);
  server.timesSince.mockReset().mockResolvedValue(null);
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 500 })));
});
afterEach(async () => { await later(5000); });

it('greets by the first name', async () => {
  await open();
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Good afternoon, Asha.');
});

it('without a name it greets without one', async () => {
  await open(HOME, { ...DATA, name: null });
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Good afternoon.');
});

it('the server sends no greeting and no date: it does not know the hour here', () => {
  go('/dashboard');
  const html = renderToString(page(Promise.resolve(HOME), DATA));
  expect(html).not.toMatch(/Good (morning|afternoon|evening)/i);
  expect(html).not.toMatch(/\b(Dec|December|Monday|2026)\b/);
  expect(html).toMatch(/<h1/);
});

it('four key numbers lead to their pages', async () => {
  await open();
  const figure = (name: RegExp) => main().getByRole('link', { name });
  expect(figure(/^Upgrades this week/)).toHaveTextContent('33 more than the week before');
  expect(figure(/^Average score/)).toHaveTextContent('85 / 100Up from 45, last 30 days');
  expect(figure(/^Active days/)).toHaveTextContent('2 of 302 days in a row');
  expect(figure(/^Library/)).toHaveTextContent('9 promptsAnd 3 notes for the AI');
  expect(['Upgrades this week', 'Average score', 'Active days', 'Library'].map((n) => figure(new RegExp('^' + n)).getAttribute('href'))).toEqual(['/dashboard/analytics', '/dashboard/analytics', '/dashboard/history', '/dashboard/library']);
});

it('the numbers follow the greeting, without a prompt box or a button', async () => {
  await open();
  expect(main().queryByRole('textbox')).toBeNull();
  expect(main().queryByRole('link', { name: 'Upgrade a prompt' })).toBeNull();
  const card = screen.getByRole('heading', { level: 1 }).closest('.hero') as HTMLElement;
  expect(within(card).queryByRole('link')).toBeNull();
  expect(within(card.nextElementSibling as HTMLElement).getAllByRole('link')).toHaveLength(4);
});

it('lists the last upgrades, each with its own address', async () => {
  await open();
  const row = main().getByRole('link', { name: /Message 1/ });
  expect(row).toHaveAttribute('href', '/dashboard/history?id=r1');
  expect(row).toHaveTextContent('ChatGPT');
  expect(within(row).getByRole('img', { name: 'Score 40 before, 80 after' })).toBeInTheDocument();
});

it('with more upgrades than were loaded, the sentence has the counted number', async () => {
  server.timesSince.mockResolvedValue({ total: 1200, times: Array(1000).fill(NOW - HOUR) });
  await open({ ...HOME, times: Array(1000).fill(NOW - HOUR) });
  expect(screen.getByRole('region', { name: 'Activity' })).toHaveTextContent('1,200 upgrades in 13 weeks');
  expect(server.timesSince.mock.calls[0].slice(1)).toEqual(['u1', new Date(2026, 9, 5).getTime()]);
});

it('until that is counted it says more than 1,000', async () => {
  await open({ ...HOME, times: Array(1000).fill(NOW - HOUR) });
  expect(screen.getByRole('region', { name: 'Activity' })).toHaveTextContent('1,000+ upgrades');
});

it('a day opens in History', async () => {
  await open();
  fireEvent.click(main().getByRole('button', { name: 'Sunday 27 December, 1 upgrade' }));
  expect(router.push).toHaveBeenCalledWith('/dashboard/history?day=2026-12-27');
});

it('rules are named apart from the notes, and text of a website starts off', async () => {
  const notes = [{ id: 'n1', project_id: 'A' }, { id: 'n2', project_id: 'A', source_site: 'web' }, { id: 'r', project_id: 'A', kind: 'rules' }];
  localStorage.setItem('promptpro_last_project:u1', JSON.stringify({ id: 'A' }));
  await open({ ...HOME, notes });
  expect(main().getByRole('link', { name: /^Acme/ })).toHaveTextContent('1 of 2 notes on, rules on');
  cleanup();
  localStorage.setItem('promptpro_note_switches:u1', JSON.stringify({ r: false }));
  await open({ ...HOME, notes: [notes[2]] });
  expect(main().getByRole('link', { name: /^Acme/ })).toHaveTextContent('Rules off');
});

it('projects say how many of their notes are on', async () => {
  localStorage.setItem('promptpro_note_switches:u1', JSON.stringify({ n1: false }));
  await open();
  expect(main().getByRole('link', { name: /^Acme/ })).toHaveTextContent('1 of 2 notes on');
  expect(main().getByRole('link', { name: /^General/ })).toHaveTextContent('No notes on');
});

it('the first visit: the way to Studio, one line on the extension, and no numbers', async () => {
  await open(FRESH, { ...DATA, projects: [] });
  expect(main().getByRole('link', { name: 'Open Studio' })).toHaveAttribute('href', '/dashboard/optimization');
  expect(main().queryByText('Upgrades this week')).toBeNull();
  expect(main().getByText('Add the extension')).toBeInTheDocument();
  expect(main().getByText('Nothing upgraded yet')).toBeInTheDocument();
  expect(screen.queryByRole('region', { name: 'Activity' })).toBeNull();
  expect(screen.getByRole('main').textContent).not.toMatch(/\b0\b/);
});

it('what could not be read is not called empty, and can be tried again', async () => {
  await open(null);
  expect(main().queryByText('Nothing upgraded yet')).toBeNull();
  expect(main().queryByText('Add the extension')).toBeNull();
  expect(main().getByText('Couldn’t load your upgrades.')).toBeInTheDocument();
  server.readHome.mockResolvedValue(HOME);
  fireEvent.click(main().getByRole('button', { name: 'Try again' }));
  await later();
  expect(main().getByRole('link', { name: /Message 1/ })).toBeInTheDocument();
});
