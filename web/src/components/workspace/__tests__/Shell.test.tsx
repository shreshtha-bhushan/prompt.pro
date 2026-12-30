import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderToString } from 'react-dom/server';
import { beforeEach, expect, it, vi } from 'vitest';
import type { SidebarData } from '@/lib/sidebar-data';
import { Shell } from '../Shell';
import { Toolbar } from '../Toolbar';
import { useNow } from '../now';
import { go, router } from '../test/next-navigation';
import { signOut } from '../test/clerk';

const DATA: SidebarData = {
  historyCount: 87, libraryCount: 4, generalNotes: 1, projects: [{ id: 'p1', name: 'PromptPro', notes: 3 }, { id: 'p2', name: 'Harbor Studio', notes: 0 }],
  name: 'Asha Rao', planTier: 'plus', creditsBalance: 342, monthlyCredits: 500, creditsResetAt: new Date(Date.now() + 12 * 864e5).toISOString(), isAdmin: false, planStatus: 'active',
};
const open = async (data: SidebarData | null | Promise<SidebarData | null> = DATA, title = 'History') => {
  await act(async () => { render(<Shell userId="u1" sidebar={Promise.resolve(data)}><Toolbar title={title} /></Shell>); });
};
const phone = () => vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('max-width'), media: query, addEventListener() {}, removeEventListener() {} }));
const current = () => screen.getAllByRole('link').filter((a) => a.getAttribute('aria-current') === 'page').map((a) => a.textContent!.replace(/\d+$/, ''));

beforeEach(() => {
  localStorage.clear();
  go('/dashboard');
  vi.clearAllMocks();
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(DATA))));
});

it.each([
  ['/dashboard', 'Home'], ['/dashboard/analytics?view=trends', 'Analytics'], ['/dashboard/library', 'Library'],
  ['/dashboard/library?project=p1', 'PromptPro'], ['/dashboard/library?project=general', 'General'],
])('at %s only %s is current', async (address, name) => {
  go(address);
  await open();
  expect(current()).toEqual([name]);
});

it('Ctrl or Command with \\ hides the sidebar and shows it again, and the focus follows', async () => {
  const user = userEvent.setup();
  await open();
  await user.keyboard('{Control>}\\{/Control}');
  expect(screen.getByRole('button', { name: /^Show sidebar/ })).toHaveFocus();
  expect(screen.getByRole('complementary', { name: 'Sidebar', hidden: true })).toHaveAttribute('inert');
  await user.keyboard('{Meta>}\\{/Meta}');
  expect(screen.getByRole('button', { name: /^Hide sidebar/ })).toHaveFocus();
  expect(screen.queryByRole('button', { name: /^Show sidebar/ })).toBeNull();
});

it('a hidden sidebar stays hidden in this browser', async () => {
  const user = userEvent.setup();
  await open();
  await user.click(screen.getByRole('button', { name: /^Hide sidebar/ }));
  document.body.innerHTML = '';
  await open();
  expect(screen.getByRole('button', { name: /^Show sidebar/ })).toBeInTheDocument();
});

it('the shortcut does not take the focus from someone who is writing', async () => {
  const user = userEvent.setup();
  await act(async () => { render(<Shell userId="u1" sidebar={Promise.resolve(DATA)}><textarea aria-label="Text" /></Shell>); });
  await user.click(screen.getByLabelText('Text'));
  await user.keyboard('{Control>}\\{/Control}');
  expect(screen.getByLabelText('Text')).toHaveFocus();
});

it('0 credits says so, with an empty meter', async () => {
  await open({ ...DATA, creditsBalance: 0 });
  const credits = screen.getByRole('link', { name: /credits/ });
  expect(credits).toHaveTextContent('0 credits');
  expect(credits).toHaveTextContent('Resets in 12 days');
  expect(credits.querySelector('.meter i')).toHaveStyle({ transform: 'scaleX(0)' });
});

it('numbers that take long hold back neither the page nor its title', async () => {
  await open(new Promise(() => {}));
  expect(screen.getByRole('heading', { level: 1, name: 'History' })).toBeVisible();
  expect(screen.getByRole('link', { name: 'Library' })).toBeInTheDocument();
  expect(screen.queryByText(/credits/)).toBeNull();
});

it('numbers that could not be read are left out: no error, and no zeros', async () => {
  await open(null);
  const sidebar = screen.getByRole('complementary', { name: 'Sidebar' });
  expect(sidebar).not.toHaveTextContent(/\d/);
  expect(sidebar).not.toHaveTextContent(/error|credits/i);
  expect(within(sidebar).getByRole('link', { name: 'General' })).toBeInTheDocument();
});

it('asks for new numbers after a change of page', async () => {
  await open();
  vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify({ ...DATA, historyCount: 88 })));
  await act(async () => go('/dashboard/history'));
  await waitFor(() => expect(screen.getByRole('link', { name: /History/ })).toHaveTextContent('88'));
});

it('the account menu leads to Settings, Plans, Help and out', async () => {
  const user = userEvent.setup();
  await open();
  await user.click(screen.getByRole('button', { name: /Asha Rao/ }));
  expect(screen.getAllByRole('menuitem').map((i) => i.textContent)).toEqual(['Settings', 'Plans and billing', 'Help', 'Sign out']);
  await user.click(screen.getByRole('menuitem', { name: 'Settings' }));
  expect(router.push).toHaveBeenCalledWith('/dashboard/settings');
  await user.click(screen.getByRole('button', { name: /Asha Rao/ }));
  await user.click(screen.getByRole('menuitem', { name: 'Sign out' }));
  expect(signOut).toHaveBeenCalled();
});

it('on a phone the panel’s bar is there, Context opens the last project, and the picture opens the rest', async () => {
  phone();
  const user = userEvent.setup();
  localStorage.setItem('promptpro_last_project:u1', 'p2');
  await open();
  const bar = screen.getByRole('navigation', { name: 'Sections' });
  expect(within(bar).getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['/dashboard', '/dashboard/history', '/dashboard/library', '/dashboard/library?project=p2']);
  await user.click(screen.getByRole('button', { name: 'Account' }));
  expect(screen.getAllByRole('menuitem').map((i) => i.textContent)).toEqual(['Search', 'Studio', 'Analytics', 'Settings', 'Plans and billing', 'Help', 'Sign out']);
});

it('a last project that is gone, or of someone else, leads to General', async () => {
  phone();
  localStorage.setItem('promptpro_last_project:u1', 'deleted');
  localStorage.setItem('promptpro_last_project:u2', 'p1');
  await open();
  expect(within(screen.getByRole('navigation', { name: 'Sections' })).getByRole('link', { name: 'Context' })).toHaveAttribute('href', '/dashboard/library?project=general');
});

function Clock() { const now = useNow(); return <p>{now === null ? 'unknown' : new Date(now).toDateString()}</p>; }
it('the time is unknown on the server, and new at midnight and when the tab is shown again', () => {
  expect(renderToString(<Clock />)).toContain('unknown');
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 28, 23, 59, 30));
  render(<Clock />);
  expect(screen.getByText('Mon Dec 28 2026')).toBeInTheDocument();
  act(() => { vi.advanceTimersByTime(31_000); });
  expect(screen.getByText('Tue Dec 29 2026')).toBeInTheDocument();
  vi.setSystemTime(new Date(2026, 11, 31, 9));
  act(() => { document.dispatchEvent(new Event('visibilitychange')); });
  expect(screen.getByText('Thu Dec 31 2026')).toBeInTheDocument();
});

it('the dashboard uses no class that the public pages style too', async () => {
  const { readFile, readdir } = await import('node:fs/promises');
  const classes = async (file: string) => new Set((await readFile(file, 'utf8')).replace(/\/\*[\s\S]*?\*\//g, '').match(/\.[a-z][\w-]*(?=[^{};]*\{)/gi));
  const site = await classes('src/app/globals.css');
  const ours = [...(await classes('src/ui/ui.css')), ...(await classes('src/components/workspace/workspace.css'))];
  expect([...new Set(ours.filter((c) => site.has(c)))]).toEqual(['.card']); // the side panel's own: no part and no page here may use it
  for (const dir of ['src/ui', 'src/components/workspace']) for (const file of await readdir(dir)) if (file.endsWith('.tsx')) expect(await readFile(`${dir}/${file}`, 'utf8'), file).not.toMatch(/className=["'{`][^"'`]*\bcard\b/);
});
