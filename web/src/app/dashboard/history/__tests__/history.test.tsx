import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Shell } from '@/components/workspace/Shell';
import { go, router } from '@/components/workspace/test/next-navigation';
import { takeDraft } from '@/lib/dashboard/draft';
import type { Page, Upgrade } from '@/lib/dashboard/rows';
import type { SidebarData } from '@/lib/sidebar-data';
import { HistoryClient } from '../history-client';

const server = vi.hoisted(() => ({ nextPage: vi.fn(), oneUpgrade: vi.fn(), deleteUpgrade: vi.fn(), clearUpgrades: vi.fn(), savePrompt: vi.fn(), unsavePrompt: vi.fn() }));
vi.mock('@/lib/dashboard/rows', async (real) => ({ ...(await real<object>()), nextPage: server.nextPage, oneUpgrade: server.oneUpgrade, deleteUpgrade: server.deleteUpgrade, clearUpgrades: server.clearUpgrades }));
const events = vi.hoisted(() => ({ trackEvent: vi.fn() }));
vi.mock('@/lib/posthog', () => events);
vi.mock('@/lib/dashboard/save-prompt', () => ({ savePrompt: server.savePrompt, unsavePrompt: server.unsavePrompt }));

const NOW = new Date(2026, 11, 28, 15).getTime();
let turn = 0;
/** Every test has its own ids, because deleted ones stay hidden */
const id = (n: number) => `00000000-0000-4000-${String(8000 + turn)}-${String(n).padStart(12, '0')}`;
const upgrade = (n: number, more: Partial<Upgrade> = {}): Upgrade => ({ id: id(n), site: 'chatgpt', strategy: 'enhance', original_prompt: `message ${n}`, upgraded_prompt: `better ${n}`, score_before: 40, score_after: 80, created_at: new Date(NOW - n * 3600e3).toISOString(), ...more });
const page = (...rows: Upgrade[]): Page<Upgrade> => ({ rows, more: false });
const DATA = { name: 'Asha', historyCount: 24, planTier: 'plus' } as SidebarData;
const NUMBERS = Promise.resolve(DATA);

const App = ({ first }: { first: Promise<Page<Upgrade> | null> }) => <Shell userId="u1" sidebar={NUMBERS}><HistoryClient firstRows={first} /></Shell>;
let show: (first: Page<Upgrade> | null) => Promise<void>;
const later = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const draw = async (work: () => void) => { await act(async () => { work(); }); await later(1); };
async function open(first: Page<Upgrade> | null, address = '/dashboard/history') {
  go(address);
  let view!: ReturnType<typeof render>;
  await draw(() => { view = render(<App first={Promise.resolve(first)} />); });
  show = (next) => draw(() => view.rerender(<App first={Promise.resolve(next)} />));
}
const list = () => screen.getByRole('region', { name: 'Upgrades' });
const item = () => screen.getByRole('region', { name: 'Upgrade' });
const titles = () => within(list()).queryAllByRole('link').map((r) => r.querySelector('b')!.textContent);
/** Not one behind a row that nobody slid aside */
const press = (name: string | RegExp, where = screen) => { const all = where.getAllByRole('button', { name }).filter((b) => !b.closest('[inert]')); expect(all).toHaveLength(1); fireEvent.click(all[0]); };
/** The answer to the question before something is deleted */
const answer = async (name: string) => { await later(0); press(name, within(screen.getByRole('dialog')) as unknown as typeof screen); await later(0); };
const pick = (name: string) => fireEvent.click(screen.getByRole(/^Newest|Oldest|Highest|improvement|site|ChatGPT|Concise|Last|Any|Studio$/.test(name) && name !== 'Open in Studio' ? 'menuitemradio' : 'menuitem', { name }));

let seen: IntersectionObserverCallback[];
let copied: string[];
beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  turn++;
  vi.clearAllMocks();
  sessionStorage.clear();
  server.nextPage.mockReset().mockResolvedValue(page());
  server.oneUpgrade.mockReset().mockResolvedValue(null);
  server.deleteUpgrade.mockReset().mockResolvedValue(true);
  server.clearUpgrades.mockReset().mockResolvedValue(true);
  server.unsavePrompt.mockReset().mockResolvedValue(true);
  server.savePrompt.mockReset().mockResolvedValue({ state: 'saved', id: 's1' });
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 500 })));
  seen = [];
  vi.stubGlobal('IntersectionObserver', class { constructor(tell: IntersectionObserverCallback) { seen.push(tell); } observe() {} disconnect() {} });
  copied = [];
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (text: string) => { copied.push(text); } } });
});
afterEach(async () => { await later(10_000); });

it('lists the upgrades by day, with the newest open beside them', async () => {
  await open(page(upgrade(1), upgrade(20), upgrade(60)));
  expect(titles()).toEqual(['Message 1', 'Message 20', 'Message 60']);
  expect(within(list()).getAllByRole('heading').map((h) => h.textContent)).toEqual(['Today', 'Yesterday', 'Previous 7 days']);
  expect(within(item()).getByRole('heading', { level: 2 })).toHaveTextContent('Message 1');
  expect(item()).toHaveTextContent('better 1');
  expect(server.nextPage).not.toHaveBeenCalled();
});

it('shows bones only until the first answer, never again for a live update', async () => {
  go('/dashboard/history');
  let view!: ReturnType<typeof render>;
  await draw(() => { view = render(<App first={new Promise(() => {})} />); });
  expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument();
  await draw(() => view.rerender(<App first={Promise.resolve(page(upgrade(1)))} />));
  expect(screen.queryByRole('status', { name: 'Loading' })).toBeNull();
  await draw(() => view.rerender(<App first={new Promise(() => {})} />));
  expect(screen.queryByRole('status', { name: 'Loading' })).toBeNull();
  expect(titles()).toEqual(['Message 1']);
});

it('a live update brings a new upgrade to the top, and the open one stays open', async () => {
  await open(page(upgrade(2), upgrade(3)));
  await show(page(upgrade(1), upgrade(2), upgrade(3)));
  expect(titles()).toEqual(['Message 1', 'Message 2', 'Message 3']);
  expect(item()).toHaveTextContent('better 2');
});

it('opens an upgrade and keeps it in the address', async () => {
  await open(page(upgrade(1), upgrade(2)));
  fireEvent.click(screen.getByRole('link', { name: /Message 2/ }));
  await later(0);
  expect(location.search).toBe(`?id=${id(2)}`);
  expect(item()).toHaveTextContent('better 2');
  expect(screen.getByRole('link', { name: /Message 2/ })).toHaveAttribute('aria-current', 'true');
  expect(router.push).not.toHaveBeenCalled();
});

it('an upgrade from the address that is not in the list is asked for', async () => {
  server.oneUpgrade.mockResolvedValue(upgrade(900));
  await open(page(upgrade(1)), `/dashboard/history?id=${id(900)}`);
  expect(server.oneUpgrade.mock.calls[0].slice(1)).toEqual(['u1', id(900)]);
  expect(item()).toHaveTextContent('better 900');
});

it('the open upgrade was deleted elsewhere: it says so, and its text can still be copied', async () => {
  await open(page(upgrade(1), upgrade(2)), `/dashboard/history?id=${id(2)}`);
  expect(item()).toHaveTextContent('better 2');
  await show(page(upgrade(1)));
  expect(item()).toHaveTextContent('This was deleted');
  expect(titles()).toEqual(['Message 1']);
  press('Copy', within(item()) as typeof screen);
  await later(0);
  expect(copied).toEqual(['better 2']);
});

it('deleted elsewhere further down than a live update reads: it says so, and the row goes', async () => {
  const many = Array.from({ length: 40 }, (_, n) => upgrade(n + 1));
  await open({ rows: many, more: true }, `/dashboard/history?id=${id(38)}`);
  expect(server.oneUpgrade).not.toHaveBeenCalled(); // it was just read
  await show({ rows: many.slice(0, 30), more: true });
  expect(item()).toHaveTextContent('This was deleted');
  expect(titles()).toHaveLength(39);
  server.oneUpgrade.mockResolvedValue(upgrade(37));
  fireEvent.click(within(list()).getByRole('link', { name: /Message 37/ }));
  await later(1);
  expect(item()).toHaveTextContent('better 37');
});

it('if that cannot be asked, it does not say deleted', async () => {
  server.oneUpgrade.mockRejectedValue(new Error('offline'));
  await open(page(upgrade(1)), `/dashboard/history?id=${id(2)}`);
  expect(item()).not.toHaveTextContent('deleted');
  server.oneUpgrade.mockResolvedValue(upgrade(2));
  press('Try again', within(item()) as typeof screen);
  await later(0);
  expect(item()).toHaveTextContent('better 2');
});

it('shows three views, and copies the one that is shown', async () => {
  await open(page(upgrade(1, { original_prompt: 'write menu\n\n[Refinement Directive: shorter]', upgraded_prompt: 'write a menu' })));
  fireEvent.click(screen.getByRole('radio', { name: 'Changes' }));
  expect(item().querySelector('ins')).toHaveTextContent('a');
  fireEvent.click(screen.getByRole('radio', { name: 'Original' }));
  expect(item()).not.toHaveTextContent('Refinement');
  press('Copy', within(item()) as typeof screen);
  await later(0);
  expect(copied).toEqual(['write menu']);
});

it('an upgrade without a score shows none, and its strategy has a name', async () => {
  await open(page(upgrade(1, { score_after: null, strategy: 'cot', site: 'Dashboard (Manual)' })));
  expect(item()).toHaveTextContent('Studio · Chain of thought');
  expect(item()).not.toHaveTextContent('prompt score');
  expect(within(list()).queryByLabelText(/Score/)).toBeNull();
});

it('deletes with Undo: the next one opens, and one delete is sent', async () => {
  await open(page(upgrade(1), upgrade(2), upgrade(3)), `/dashboard/history?id=${id(2)}`);
  press('Delete');
  await later(0);
  expect(screen.getByRole('dialog', { name: 'Delete this upgrade?' })).toHaveTextContent('“Message 2” leaves your history.');
  expect(titles()).toHaveLength(3);
  await answer('Delete');
  expect(titles()).toEqual(['Message 1', 'Message 3']);
  expect(item()).toHaveTextContent('better 3');
  await later(7000);
  expect(server.deleteUpgrade.mock.calls.map((c) => c.slice(1))).toEqual([['u1', id(2)]]);
});

it('Undo puts it back where it was', async () => {
  await open(page(upgrade(1), upgrade(2), upgrade(3)), `/dashboard/history?id=${id(2)}`);
  press('Delete');
  await answer('Delete');
  press('Undo');
  await later(7000);
  expect(titles()).toEqual(['Message 1', 'Message 2', 'Message 3']);
  expect(server.deleteUpgrade).not.toHaveBeenCalled();
});

it('Keep, or closing the question, deletes nothing', async () => {
  await open(page(upgrade(1), upgrade(2)));
  press('Delete');
  await answer('Keep');
  press('Delete');
  await later(0);
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
  await later(7000);
  expect(titles()).toHaveLength(2);
  expect(server.deleteUpgrade).not.toHaveBeenCalled();
});

it('a row that is slid aside asks too, and stays when it is kept', async () => {
  await open(page(upgrade(1), upgrade(2)));
  const behind = () => screen.getByRole('link', { name: /Message 2/ }).closest('.swipe')!.querySelector('.sact.r')!;
  fireEvent.click(behind());
  await answer('Keep');
  expect(titles()).toHaveLength(2);
  fireEvent.click(behind());
  await answer('Delete');
  await later(400);
  expect(titles()).toEqual(['Message 1']);
});

it('filters by strategy and date, and sorts by age and score', async () => {
  await open(page(upgrade(1)));
  press('Strategy'); pick('Concise');
  await later(300);
  expect(server.nextPage.mock.lastCall![2]).toMatchObject({ strategy: 'concise', sort: 'new' });
  press('Date'); pick('Last 7 days');
  await later(300);
  expect(server.nextPage.mock.lastCall![2].day).toEqual({ from: new Date(2026, 11, 22).toISOString(), to: new Date(2026, 11, 29).toISOString() });
  press('Sort: Newest'); pick('Highest score');
  await later(300);
  expect(server.nextPage.mock.lastCall![2]).toMatchObject({ strategy: 'concise', sort: 'score' });
  press('Sort: Highest score'); pick('Oldest');
  await later(300);
  expect(server.nextPage.mock.lastCall![2].sort).toBe('old');
});

it('Sync asks the server again and says how it went', async () => {
  await open(page(upgrade(2)));
  server.nextPage.mockResolvedValue(page(upgrade(1), upgrade(2)));
  press('More'); pick('Sync');
  await later(0);
  expect(titles()).toEqual(['Message 1', 'Message 2']);
  expect(screen.getByText('Up to date')).toBeInTheDocument();
  server.nextPage.mockRejectedValue(new Error('offline'));
  press('More'); pick('Sync');
  await later(0);
  expect(screen.getByText('Couldn’t sync. Check your connection.')).toBeInTheDocument();
  expect(titles()).toHaveLength(2);
});

it('an empty history says so and leads to Studio', async () => {
  await open(page());
  expect(screen.getByRole('heading', { name: 'No upgrades yet' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Open Studio' })).toHaveAttribute('href', '/dashboard/optimization');
  expect(screen.queryByRole('searchbox')).toBeNull();
});

it('search asks the server once the typing stops, and Clear undoes a search without a match', async () => {
  await open(page(upgrade(1)));
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'zeb' } });
  await later(100);
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'zebra' } });
  await later(300);
  expect(server.nextPage.mock.calls.map((c) => c[2].query)).toEqual(['zebra']);
  expect(screen.getByRole('heading', { name: 'No matches' })).toBeInTheDocument();
  server.nextPage.mockResolvedValue(page(upgrade(1)));
  press('Clear');
  await later(300);
  expect(screen.getByRole('searchbox')).toHaveValue('');
  expect(screen.getByRole('searchbox')).toHaveFocus();
  expect(titles()).toEqual(['Message 1']);
});

it('filters by site and sorts by improvement, and says how far back that goes', async () => {
  await open(page(upgrade(1)));
  press('Site');
  pick('ChatGPT');
  await later(300);
  expect(server.nextPage.mock.lastCall![2]).toMatchObject({ site: 'chatgpt', sort: 'new' });
  server.nextPage.mockResolvedValue({ rows: [upgrade(5), upgrade(2)], more: false, since: new Date(2026, 11, 1, 9).toISOString() });
  press('Sort: Newest');
  pick('Biggest improvement');
  await later(300);
  expect(server.nextPage.mock.lastCall![2]).toMatchObject({ site: 'chatgpt', sort: 'jump' });
  expect(within(list()).getByRole('heading')).toHaveTextContent('Biggest improvement');
  expect(list()).toHaveTextContent('From the last 28 days. Upgrades without a score are left out.');
  press('Remove the filter ChatGPT');
  await later(300);
  expect(server.nextPage.mock.lastCall![2]).toMatchObject({ site: '', sort: 'jump' });
});

it('leaves no row of the old order behind when the sort changes back', async () => {
  const mixed = [upgrade(30), upgrade(1), upgrade(31), upgrade(2), upgrade(32)];
  server.nextPage.mockResolvedValue({ rows: mixed, more: false, since: new Date(NOW - 864e5 * 2).toISOString() });
  await open(page(upgrade(1), upgrade(2)));
  press('Sort: Newest');
  pick('Biggest improvement');
  await later(1);
  expect(titles()).toHaveLength(5);
  server.nextPage.mockResolvedValue(page(upgrade(3)));
  press('Sort: Biggest improvement');
  pick('Newest');
  expect(within(list()).getAllByRole('heading').map((h) => h.textContent)).toEqual(['Biggest improvement']); // it is still the old list
  await later(1);
  expect(titles()).toEqual(['Message 3']);
});

it('one day comes from the address and can be taken off', async () => {
  server.nextPage.mockResolvedValue(page(upgrade(1)));
  await open(page(upgrade(1), upgrade(20)), '/dashboard/history?day=2026-12-28');
  expect(server.nextPage.mock.calls[0][2].day).toEqual({ from: new Date(2026, 11, 28).toISOString(), to: new Date(2026, 11, 29).toISOString() });
  expect(titles()).toEqual(['Message 1']);
  press('Remove the filter 28 Dec');
  await later(300);
  expect(location.search).toBe('');
});

it('older upgrades load when the end comes near, after the last row there is', async () => {
  await open({ rows: [upgrade(1), upgrade(2)], more: true });
  server.nextPage.mockResolvedValue(page(upgrade(3)));
  await act(async () => { seen.at(-1)!([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver); });
  await later(0);
  expect(server.nextPage.mock.lastCall![2].after.id).toBe(id(2));
  expect(titles()).toEqual(['Message 1', 'Message 2', 'Message 3']);
  expect(screen.queryByRole('button', { name: 'Show older upgrades' })).toBeNull();
  expect(list()).toHaveTextContent('Plus keeps upgrades for 180 days');
});

it('older upgrades that did not come can be asked for again, and the list stays', async () => {
  await open({ rows: [upgrade(1)], more: true });
  server.nextPage.mockRejectedValue(new Error('offline'));
  press('Show older upgrades');
  await later(0);
  expect(titles()).toEqual(['Message 1']);
  server.nextPage.mockResolvedValue(page(upgrade(2)));
  press('Try again');
  await later(0);
  expect(titles()).toEqual(['Message 1', 'Message 2']);
});

it('without an answer it says so, not that the history is empty', async () => {
  server.nextPage.mockRejectedValue(new Error('offline'));
  await open(null);
  expect(screen.queryByText('No upgrades yet')).toBeNull();
  expect(screen.getByRole('heading', { name: 'Couldn’t load your history' })).toBeInTheDocument();
  server.nextPage.mockResolvedValue(page(upgrade(1)));
  press('Try again');
  await later(0);
  expect(titles()).toEqual(['Message 1']);
});

it('the arrow keys walk through the list, / goes to the search, Delete deletes', async () => {
  await open(page(upgrade(1), upgrade(2)));
  fireEvent.keyDown(document.body, { key: 'ArrowDown' });
  await later(0);
  expect(item()).toHaveTextContent('better 2');
  expect(screen.getByRole('link', { name: /Message 2/ })).toHaveFocus();
  fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
  await later(0);
  expect(item()).toHaveTextContent('better 2');
  fireEvent.keyDown(document.activeElement!, { key: '/' });
  expect(screen.getByRole('searchbox')).toHaveFocus();
  fireEvent.keyDown(document.activeElement!, { key: 'Delete' });
  expect(titles()).toHaveLength(2);
  screen.getByRole('link', { name: /Message 2/ }).focus();
  fireEvent.keyDown(document.activeElement!, { key: 'Delete' });
  await answer('Delete');
  expect(titles()).toEqual(['Message 1']);
  expect(screen.getByRole('link', { name: /Message 1/ })).toHaveFocus();
});

it('a right-click on a row copies, saves, opens in Studio and deletes', async () => {
  await open(page(upgrade(1), upgrade(2)));
  const menu = () => fireEvent.contextMenu(screen.getByRole('link', { name: /Message 2/ }), { button: 2, clientX: 20, clientY: 20 });
  menu(); pick('Copy');
  await later(0);
  expect(copied).toEqual(['better 2']);
  menu(); pick('Save to Library');
  await later(0);
  expect(server.savePrompt.mock.calls[0].slice(1)).toEqual(['u1', 'Message 2', 'better 2']);
  menu(); pick('Delete');
  await answer('Delete');
  expect(titles()).toEqual(['Message 1']);
});

it('Open in Studio takes the original message along', async () => {
  await open(page(upgrade(1)));
  press('Open in Studio');
  expect(router.push).toHaveBeenCalledWith('/dashboard/optimization');
  expect(takeDraft('u1')).toEqual({ text: 'message 1', projectId: null });
});

it('saves to the Library, says so only when it is true, and offers Undo', async () => {
  await open(page(upgrade(1)));
  server.savePrompt.mockResolvedValueOnce({ state: 'failed' });
  press('Save to Library');
  await later(0);
  expect(screen.getByText('Couldn’t save it. Check your connection and try again.')).toBeInTheDocument();
  expect(events.trackEvent).not.toHaveBeenCalled();
  press('Try again');
  await later(0);
  expect(screen.getByText('Saved to Library')).toBeInTheDocument();
  expect(events.trackEvent.mock.calls).toEqual([['prompt_saved', { source: 'dashboard' }]]);
  expect(screen.getByRole('button', { name: 'In your Library' })).toBeDisabled();
  press('Undo');
  await later(0);
  expect(server.unsavePrompt.mock.calls[0].slice(1)).toEqual(['u1', 's1']);
  expect(screen.getByRole('button', { name: 'Save to Library' })).toBeEnabled();
});

it('Clear all asks first and says how many', async () => {
  await open(page(upgrade(1), upgrade(2)));
  press('More');
  pick('Clear history');
  const box = within(screen.getByRole('dialog'));
  expect(screen.getByRole('dialog')).toHaveTextContent('This deletes 2 upgrades from your account.');
  press('Keep history', box as typeof screen);
  expect(server.clearUpgrades).not.toHaveBeenCalled();
  await later(500);
  press('More');
  pick('Clear history');
  press('Clear history', within(screen.getByRole('dialog')) as typeof screen);
  await later(0);
  expect(server.clearUpgrades).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('heading', { name: 'No upgrades yet' })).toBeInTheDocument();
});

it('the way back leads to the list, with the focus on the upgrade that was open', async () => {
  await open(page(upgrade(1), upgrade(2)), `/dashboard/history?id=${id(2)}`);
  press('Back to the list');
  await later(0);
  expect(location.search).toBe('');
  expect(screen.getByRole('link', { name: /Message 2/ })).toHaveFocus();
});
