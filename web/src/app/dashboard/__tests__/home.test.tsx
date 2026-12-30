import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Shell } from '@/components/workspace/Shell';
import { go, router } from '@/components/workspace/test/next-navigation';
import { takeDraft } from '@/lib/dashboard/draft';
import type { Home } from '@/lib/dashboard/home';
import type { Upgrade } from '@/lib/dashboard/rows';
import type { SidebarData } from '@/lib/sidebar-data';
import { HomeClient } from '../home-client';

const server = vi.hoisted(() => ({ readHome: vi.fn(), timesSince: vi.fn() }));
vi.mock('@/lib/dashboard/home', async (real) => ({ ...(await real<object>()), readHome: server.readHome, timesSince: server.timesSince }));

const NOW = new Date(2026, 11, 28, 15).getTime();
const HOUR = 3600e3;
const upgrade = (n: number): Upgrade => ({ id: `r${n}`, site: 'chatgpt', strategy: 'enhance', original_prompt: `message ${n}`, upgraded_prompt: `better ${n}`, score_before: 40, score_after: 80, created_at: new Date(NOW - n * HOUR).toISOString() });
const HOME: Home = { recent: [upgrade(1), upgrade(2)], times: [NOW - HOUR, NOW - 2 * HOUR, NOW - 26 * HOUR], notes: [{ id: 'n1', project_id: 'A' }, { id: 'n2', project_id: 'A' }, { id: 'n3', project_id: null }] };
const FRESH: Home = { recent: [], times: [], notes: [] };
const DATA = { name: 'Asha Rao', planTier: 'plus', projects: [{ id: 'A', name: 'Acme', notes: 2 }] } as SidebarData;
const later = (ms = 1) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const page = (home: Promise<Home | null>, data: SidebarData | null) => <Shell userId="u1" sidebar={Promise.resolve(data)}><HomeClient first={home} /></Shell>;
async function open(home: Home | null = HOME, data: SidebarData | null = DATA) {
  go('/dashboard');
  await act(async () => { render(page(Promise.resolve(home), data)); });
  await later();
}
const main = () => within(screen.getByRole('main'));
const box = () => main().getByRole('textbox', { name: 'Your prompt' });
const write = (text: string) => fireEvent.change(box(), { target: { value: text } });
const studio = () => main().getByRole('button', { name: 'Open in Studio' });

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

it('"Open in Studio" carries the text and the project over, and asks no server', async () => {
  await open();
  fireEvent.click(main().getByRole('button', { name: /^Project: General/ }));
  fireEvent.click(screen.getByRole('menuitemradio', { name: 'Acme' }));
  await later();
  expect(main().getByRole('button', { name: /^Project: Acme/ })).toHaveTextContent('2 notes');
  write('hello');
  fireEvent.click(studio());
  expect(takeDraft('u1')).toEqual({ text: 'hello', projectId: 'A' });
  expect(router.push).toHaveBeenCalledWith('/dashboard/optimization');
  expect(vi.mocked(fetch).mock.calls.filter(([address]) => address !== '/api/sidebar')).toEqual([]); // the numbers, as on every change of page
});

it('Ctrl Enter opens Studio too', async () => {
  await open();
  write('hello');
  fireEvent.keyDown(box(), { key: 'Enter', ctrlKey: true });
  expect(takeDraft('u1')?.text).toBe('hello');
});

it('a text that is too long is not cut, and the button says why it waits', async () => {
  await open();
  write('x'.repeat(10_001));
  expect((box() as HTMLTextAreaElement).value).toHaveLength(10_001);
  expect(studio()).toBeDisabled();
  expect(main().getByText('1 character too long.')).toBeInTheDocument();
});

it('a half-written text is still there after another page', async () => {
  await open();
  write('half a thought');
  document.body.replaceChildren();
  await open();
  expect(box()).toHaveValue('half a thought');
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

it('projects say how many of their notes are on', async () => {
  localStorage.setItem('promptpro_note_switches:u1', JSON.stringify({ n1: false }));
  await open();
  expect(main().getByRole('link', { name: /^Acme/ })).toHaveTextContent('1 of 2 notes on');
  expect(main().getByRole('link', { name: /^General/ })).toHaveTextContent('No notes on');
});

it('the first visit: the composer, one line on the extension, and no zeros', async () => {
  await open(FRESH, { ...DATA, projects: [] });
  expect(box()).toBeInTheDocument();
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
