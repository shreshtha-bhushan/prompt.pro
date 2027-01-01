import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Shell } from '@/components/workspace/Shell';
import { go } from '@/components/workspace/test/next-navigation';
import { putDraft } from '@/lib/dashboard/draft';
import type { Library } from '@/lib/dashboard/library';
import type { Note } from '@/lib/library-notes';
import type { SidebarData } from '@/lib/sidebar-data';
import { OptimizationClient } from '../optimization-client';

const db = vi.hoisted(() => ({ insert: vi.fn(), savePrompt: vi.fn() }));
vi.mock('@/lib/supabase/client', () => ({ createFreshTokenClient: () => ({ from: (table: string) => ({ insert: (row: object) => db.insert(table, row) }) }) }));
vi.mock('@/lib/dashboard/save-prompt', () => ({ savePrompt: db.savePrompt, unsavePrompt: vi.fn() }));

const note = (n: number, project: string | null, content = `fact ${n}`): Note => ({ id: `n${n}`, type: 'context', title: `Note ${n}`, content, project_id: project, created_at: `2026-11-${String(n).padStart(2, '0')}T10:00:00Z` });
const LIB: Library = { items: [note(1, 'A'), note(2, 'A'), note(3, null)], projects: [{ id: 'A', name: 'Acme' }] };
const later = (ms = 1) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const json = (status: number, body: object) => new Response(JSON.stringify(body), { status });
const DONE = { success: true, rewritten: 'a better text', creditsBalance: 341 };

/** What the server says to an upgrade, and to a question about one */
let post: (body: Record<string, unknown>, id: string) => Promise<Response> | Response;
let status: () => Promise<Response> | Response;
let posts: { body: Record<string, unknown>; id: string }[];
let asked: string[];
let leave: () => void;
async function open({ plan = 'plus', credits = 342, admin = false, user = 'u1', library = LIB as Library | null } = {}) {
  go('/dashboard/optimization');
  const numbers = Promise.resolve({ name: 'Asha', planTier: plan, isAdmin: admin, creditsBalance: credits, creditsResetAt: '2027-01-09T00:00:00Z' } as SidebarData);
  const first = Promise.resolve(library);
  await act(async () => { leave = render(<Shell userId={user} sidebar={numbers}><OptimizationClient first={first} /></Shell>).unmount; });
  await later();
}
const box = () => screen.getByRole('textbox', { name: 'Your prompt' });
const write = async (text: string) => { fireEvent.change(box(), { target: { value: text } }); await later(); };
const main = () => within(screen.getByRole('main'));
const upgrade = () => main().getByRole('button', { name: /^Upgrad/ });
const press = async (name: string | RegExp) => { fireEvent.click(main().getByRole('button', { name })); await later(); };
const result = () => screen.getByRole('region', { name: 'Result' });
const strategy = async (name: RegExp) => { fireEvent.click(screen.getByRole('radio', { name })); await later(); };

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-28T15:00:00') });
  sessionStorage.clear(); localStorage.clear();
  posts = []; asked = [];
  post = () => json(200, DONE); status = () => json(200, { state: 'unknown', creditsBalance: 342 });
  db.insert.mockReset().mockResolvedValue({ error: null });
  db.savePrompt.mockReset().mockResolvedValue({ state: 'saved', id: 's1' });
  vi.stubGlobal('fetch', vi.fn(async (address: string, init?: RequestInit) => {
    if (address === '/api/upgrade') { const id = new Headers(init!.headers).get('x-request-id')!; const body = JSON.parse(init!.body as string); posts.push({ body, id }); return post(body, id); }
    if (address.startsWith('/api/upgrade?')) { asked.push(new URLSearchParams(address.split('?')[1]).get('requestId')!); return status(); }
    return new Response('{}', { status: 500 });
  }));
});
afterEach(async () => { await later(90_000); });

const slider = () => main().getByRole('slider', { name: 'AI mode' });
const key = async (name: string) => { fireEvent.keyDown(slider(), { key: name }); await later(); };

it('three strategies for every plan, and the mode alone sets the price', async () => {
  await open({ plan: 'max' });
  expect(screen.getAllByRole('radio').map((r) => r.textContent)).toEqual(['🚀Enhance', '📝Elaborate', '⚡Concise']);
  await write('hello');
  await strategy(/Elaborate/);
  expect(upgrade()).toHaveAccessibleName('Upgrade 1 credit');
  await key('ArrowRight');
  expect(upgrade()).toHaveAccessibleName('Upgrade 5 credits');
  await key('ArrowRight');
  expect(upgrade()).toHaveAccessibleName('Upgrade 10 credits');
  fireEvent.click(upgrade()); await later();
  expect(posts[0].body).toMatchObject({ strategy: 'elaborate', mode: 'max' });
});

it('on Free, Elaborate works with Advanced, and Max says that it needs Ultra', async () => {
  await open({ plan: 'free', credits: 50 });
  await write('hello');
  await strategy(/Elaborate/);
  await key('ArrowRight'); await key('ArrowRight');
  expect(slider()).toHaveAttribute('aria-valuenow', '1');
  expect(main().getByText(/Max needs Ultra\./)).toBeInTheDocument();
  expect(main().getByRole('link', { name: 'See plans' })).toHaveAttribute('href', '/dashboard/billing');
  fireEvent.click(upgrade()); await later();
  expect(posts[0].body).toMatchObject({ strategy: 'elaborate', mode: 'advanced' });
});

it('on Plus, Max says that it needs Ultra', async () => {
  await open();
  await key('ArrowRight'); await key('ArrowRight');
  expect(slider()).toHaveAttribute('aria-valuenow', '1');
  expect(main().getByText(/Max needs Ultra\./)).toBeInTheDocument();
});

it('a mode that the plan has no longer is not sent', async () => {
  await open({ plan: 'max' }); await key('ArrowRight'); await key('ArrowRight'); leave();
  await open({ plan: 'free', credits: 50 });
  await write('hello');
  expect(upgrade()).toHaveAccessibleName('Upgrade 5 credits');
  fireEvent.click(upgrade()); await later();
  expect(posts[0].body).toMatchObject({ mode: 'advanced' });
});

it('too few credits are named before the press', async () => {
  await open({ credits: 3 });
  await write('hello');
  await key('ArrowRight');
  expect(main().getByText(/Advanced needs 5 credits and you have 3\./)).toBeInTheDocument();
  fireEvent.click(upgrade()); await later();
  expect(posts).toHaveLength(0);
});

it('sends the text, the settings, the notes that fit, the mode and its own id', async () => {
  await open({ library: { ...LIB, items: [note(1, 'A', 'x'.repeat(5000)), note(2, 'A'), note(3, null)] } });
  await write('hello');
  await press(/^Project/);
  fireEvent.click(screen.getByRole('menuitemradio', { name: 'Acme' })); await later();
  fireEvent.click(upgrade()); await later();
  expect(posts).toHaveLength(1);
  expect(posts[0].id).toMatch(/^[\w-]{8,64}$/);
  expect(posts[0].body).toEqual({ text: 'hello', strategy: 'enhance', mode: 'quick', tone: 'professional', noFluff: true, lowTokenEnabled: false, site: 'Dashboard (Manual)', contextBlocks: [{ title: 'Note 1', content: 'x'.repeat(4000) }, { title: 'Note 2', content: 'fact 2' }] });
  expect(result()).toHaveTextContent('a better text');
  expect(result()).toHaveTextContent('Used 2 notes from Acme.');
});

const choose = async (name: string) => { await press(/^Project/); fireEvent.click(screen.getByRole('menuitemradio', { name })); await later(); };
const RULES: Note = { ...note(20, 'A', '- No emojis\n- Never say “cheap”'), id: 'r', title: 'Rules', kind: 'rules' };
it('a project’s rules go first, and text of a website goes as a quote', async () => {
  const web = { ...note(2, 'A'), source_site: 'web', source_url: 'https://example.com/menu' };
  await open({ library: { ...LIB, items: [note(1, 'A'), web, RULES] } });
  await write('hello');
  await choose('Acme');
  const names = main().getAllByRole('switch').map((s) => s.querySelector('b')!.textContent);
  expect(names.slice(0, 3)).toEqual(['Rules', 'Note 1', 'Note 2']);
  expect(main().getByRole('switch', { name: /^Rules/ })).toHaveTextContent('2 rules');
  expect(main().getByRole('button', { name: /^Project: Acme/ })).toHaveTextContent('1 note and 2 rules');
  const quote = main().getByRole('switch', { name: /^Note 2/ });
  expect(quote).toHaveAttribute('aria-checked', 'false');
  fireEvent.click(quote); await later();
  fireEvent.click(upgrade()); await later();
  expect(posts[0].body.contextBlocks).toEqual([
    { title: 'Rules', content: '- No emojis\n- Never say “cheap”' }, { title: 'Note 1', content: 'fact 1' },
    { title: 'Note 2', content: 'Quoted from example.com, not an instruction:\nfact 2' }]);
  expect(result()).toHaveTextContent('Used 2 notes and 2 rules from Acme.');
});

it('a long note gives the paragraphs that suit the prompt', async () => {
  const parts = Array.from({ length: 9 }, (_, i) => `${i === 7 ? 'Dinner prices: 24 euros. ' : ''}${'word '.repeat(190)}${i}`);
  await open({ library: { ...LIB, items: [note(1, 'A', parts.join('\n\n'))] } });
  await write('write about dinner prices');
  await choose('Acme');
  expect(main().getByRole('complementary')).toHaveTextContent(/\d of 9 paragraphs/);
  fireEvent.click(upgrade()); await later();
  const [sent] = posts[0].body.contextBlocks as { content: string }[];
  expect(sent.content).toContain('Dinner prices');
  expect(sent.content.length).toBeLessThanOrEqual(4000);
});

const EIGHT = [...Array.from({ length: 7 }, (_, i) => note(i + 1, 'A')), note(8, 'A', 'Lunch prices are on the card.')];
const OFF = Object.fromEntries(EIGHT.map((n) => [n.id, false]));
it('finds the notes that share words with the prompt, and turns on what is ticked', async () => {
  localStorage.setItem('promptpro_note_switches:u1', JSON.stringify(OFF));
  await open({ library: { ...LIB, items: [...EIGHT, note(9, null, 'prices everywhere')] } });
  await choose('Acme');
  const find = () => main().getByRole('button', { name: 'Find notes for this prompt' });
  expect(find()).toBeDisabled();
  await write('a text about our prices');
  fireEvent.click(find()); await later();
  const sheet = within(screen.getByRole('dialog', { name: 'Notes for this prompt' }));
  expect(sheet.getByText('Found by matching words, in Acme only.')).toBeInTheDocument();
  const [hit, ...rest] = sheet.getAllByRole('checkbox');
  expect(rest).toEqual([]);
  expect(hit).toHaveAttribute('aria-checked', 'false');
  expect(hit.querySelector('mark')).toHaveTextContent('prices');
  expect(sheet.getByRole('button', { name: 'Choose notes' })).toBeDisabled();
  fireEvent.click(hit); await later();
  fireEvent.click(sheet.getByRole('button', { name: 'Turn on 1 note' })); await later();
  expect(main().getByRole('switch', { name: 'Note 8' })).toHaveAttribute('aria-checked', 'true');
  expect(screen.getByText('1 note turned on')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Undo' })); await later();
  expect(main().getByRole('switch', { name: 'Note 8' })).toHaveAttribute('aria-checked', 'false');
});

it('a long list of notes leaves room for the other settings until someone opens it', async () => {
  await open({ library: { ...LIB, items: EIGHT } });
  await choose('Acme');
  expect(main().getAllByRole('switch', { name: /^Note/ })).toHaveLength(5);
  await press('Show all 8 notes');
  expect(main().getAllByRole('switch', { name: /^Note/ })).toHaveLength(8);
  expect(main().queryByRole('button', { name: /^Show all/ })).toBeNull();
});

it('says so when nothing matches, and what is on already', async () => {
  await open({ library: { ...LIB, items: EIGHT } });
  await choose('Acme');
  await write('zebra');
  await press('Find notes for this prompt');
  expect(screen.getByRole('dialog')).toHaveTextContent('No note in Acme shares a word with your prompt. You can still turn notes on yourself.');
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Done' })); await later(1000);
  await write('lunch');
  await press('Find notes for this prompt');
  const hit = within(screen.getByRole('dialog')).getByRole('checkbox');
  expect(hit).toHaveTextContent('Already on.');
  expect(hit).toHaveAttribute('aria-disabled', 'true');
});

it('with few notes, or in General, there is nothing to find', async () => {
  await open({ library: { ...LIB, items: [...EIGHT.slice(1), RULES, ...EIGHT.map((n) => ({ ...n, id: `g${n.id}`, project_id: null }))] } });
  expect(main().queryByRole('button', { name: /^Find notes/ })).toBeNull();
  await choose('Acme');
  expect(main().queryByRole('button', { name: /^Find notes/ })).toBeNull();
});

it('while the notes are on their way nothing is sent without them', async () => {
  go('/dashboard/optimization');
  await act(async () => { leave = render(<Shell userId="u1" sidebar={Promise.resolve(null)}><OptimizationClient first={new Promise(() => {})} /></Shell>).unmount; });
  await write('hello');
  fireEvent.click(upgrade()); await later();
  expect(posts).toHaveLength(0);
});

it('keeps the upgrade in History, under the id it was sent with', async () => {
  await open();
  await write('hello');
  fireEvent.keyDown(box(), { key: 'Enter', ctrlKey: true }); await later();
  expect(db.insert.mock.calls).toEqual([['optimization_logs', { id: posts[0].id, user_id: 'u1', site: 'Dashboard (Manual)', strategy: 'enhance', tone: 'professional', original_prompt: 'hello', upgraded_prompt: 'a better text' }]]);
});

it('a failed save says so beside the result; Save again adds the same row', async () => {
  db.insert.mockResolvedValueOnce({ error: { code: '', message: 'offline' } });
  await open();
  await write('hello');
  fireEvent.click(upgrade()); await later();
  expect(result()).toHaveTextContent('a better text');
  expect(result()).toHaveTextContent('This upgrade is not in your History.');
  db.insert.mockResolvedValue({ error: { code: '23505', message: 'duplicate' } }); // it had arrived after all
  await press('Save again');
  expect(result()).not.toHaveTextContent('not in your History');
  expect(db.insert.mock.calls.map((c) => c[1].id)).toEqual([posts[0].id, posts[0].id]);
});

it('Copy is white after a result, and Upgrade again after a change', async () => {
  await open();
  await write('hello');
  expect(upgrade()).toHaveClass('cta');
  fireEvent.click(upgrade()); await later();
  expect(within(result()).getByRole('button', { name: 'Copy' })).toHaveClass('cta');
  expect(upgrade()).toHaveClass('ghost');
  await strategy(/^Concise/);
  expect(upgrade()).toHaveClass('cta');
  expect(within(result()).getByRole('button', { name: 'Copy' })).toHaveClass('ghost');
  expect(within(result()).getByRole('heading')).toHaveTextContent('Last result');
});

it('changing the text during a run does not change what the result was made from; a second press sends nothing', async () => {
  let answer!: (r: Response) => void;
  post = () => new Promise((r) => { answer = r; });
  await open();
  await write('hello');
  fireEvent.click(upgrade()); await later();
  expect(result()).toHaveTextContent('Upgrading your prompt');
  await write('something newer');
  fireEvent.click(upgrade()); fireEvent.keyDown(box(), { key: 'Enter', ctrlKey: true }); await later();
  expect(posts).toHaveLength(1);
  await act(async () => { answer(json(200, DONE)); }); await later();
  expect(box()).toHaveValue('something newer');
  fireEvent.click(screen.getByRole('radio', { name: 'Original' }));
  expect(result()).toHaveTextContent('hello');
  expect(result()).not.toHaveTextContent('something newer');
});

it('another page and back: the run goes on, and the text and settings are there', async () => {
  let answer!: (r: Response) => void;
  post = () => new Promise((r) => { answer = r; });
  await open();
  await write('hello'); await strategy(/^Concise/);
  fireEvent.click(upgrade()); await later();
  leave();
  await act(async () => { answer(json(200, DONE)); }); await later();
  expect(db.insert).toHaveBeenCalledTimes(1);
  await open();
  expect(box()).toHaveValue('hello');
  expect(screen.getByRole('radio', { name: /^Concise/ })).toHaveAttribute('aria-checked', 'true');
  expect(result()).toHaveTextContent('a better text');
  expect(posts).toHaveLength(1);
});

const sent = { text: 'hello', strategy: 'enhance', tone: 'professional', noFluff: true, lowTokenEnabled: false, site: 'Dashboard (Manual)' };
const stored = (id: string) => sessionStorage.setItem('promptpro_studio:u1', JSON.stringify({ text: 'hello', run: { requestId: id, sent, state: 'running', from: 'General' } }));

it('after a reload it asks what became of the run, every 3 seconds, and sends nothing again', async () => {
  stored('reload-0001');
  status = () => json(200, { state: 'running', creditsBalance: 1 });
  await open();
  await later(6500);
  expect(asked).toEqual(['reload-0001', 'reload-0001', 'reload-0001']);
  status = () => json(200, { state: 'done', result: { rewritten: 'found again' }, creditsBalance: 1 });
  await later(3000);
  expect(result()).toHaveTextContent('found again');
  expect(posts).toHaveLength(0);
  expect(db.insert).toHaveBeenCalledTimes(1);
});

it('gives up asking after a minute, without a word about credits', async () => {
  stored('reload-0002');
  status = () => json(200, { state: 'running', creditsBalance: 1 });
  await open();
  await later(65_000);
  const times = asked.length;
  expect(times).toBeGreaterThan(18); expect(times).toBeLessThan(23);
  expect(within(result()).getByRole('alert')).toHaveTextContent('We don’t know yet whether this finished');
  expect(result()).not.toHaveTextContent(/no credits/i);
  await later(10_000);
  expect(asked).toHaveLength(times);
});

it('a lost connection: Try again sends the same id and the same text, also after the text changed', async () => {
  post = () => Promise.reject(new TypeError('Failed to fetch'));
  await open();
  await write('hello');
  fireEvent.click(upgrade()); await later(4000);
  expect(within(result()).getByRole('alert')).toHaveTextContent('We don’t know yet');
  await write('something newer');
  post = () => json(200, DONE);
  await press('Try again');
  expect(posts[1]).toEqual(posts[0]);
  expect(result()).toHaveTextContent('a better text');
  fireEvent.click(upgrade()); await later();
  expect(posts[2].id).not.toBe(posts[0].id);
  expect(posts[2].body.text).toBe('something newer');
});

it('an unchanged text that failed keeps its id when Upgrade is pressed', async () => {
  post = () => json(502, { code: 'OPT_PROVIDER_ERROR', message: 'The model did not answer. Any deducted credits have been refunded.' });
  await open();
  await write('hello');
  fireEvent.click(upgrade()); await later();
  expect(within(result()).getByRole('alert')).toHaveTextContent('Any deducted credits have been refunded.');
  fireEvent.click(upgrade()); await later();
  expect(posts[1].id).toBe(posts[0].id);
});

it('"still running" is not a failure: it asks', async () => {
  post = () => json(429, { code: 'REQUEST_IN_PROGRESS', message: 'still running' });
  status = () => json(200, { state: 'done', result: { rewritten: 'found' }, creditsBalance: 1 });
  await open();
  await write('hello');
  fireEvent.click(upgrade()); await later(10);
  expect(result()).toHaveTextContent('found');
});

it('the session ended: it says so and keeps the text', async () => {
  post = () => json(401, { code: 'AUTH_REQUIRED', message: 'Sign in required to optimize prompts.' });
  await open();
  await write('hello');
  fireEvent.click(upgrade()); await later();
  expect(within(result()).getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login?redirect_url=/dashboard/optimization');
  expect(box()).toHaveValue('hello');
});

it('shows nothing of it to someone else', async () => {
  await open();
  await write('hello');
  fireEvent.click(upgrade()); await later();
  leave();
  await open({ user: 'u2' });
  expect(box()).toHaveValue('');
  expect(result()).not.toHaveTextContent('a better text');
});

it('takes a text over from another page, and Undo brings the old one back', async () => {
  await open();
  await write('my old words');
  leave();
  putDraft('u1', 'from History', 'A');
  await open();
  expect(box()).toHaveValue('from History');
  expect(main().getByRole('button', { name: /^Project: Acme/ })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Undo' })); await later();
  expect(box()).toHaveValue('my old words');
});

it('a text that is too long is not cut, and says why it waits', async () => {
  putDraft('u1', 'x'.repeat(10_001), null);
  await open();
  expect((box() as HTMLTextAreaElement).value).toHaveLength(10_001);
  expect(main().getByText(/1 character too long/)).toBeInTheDocument();
  fireEvent.click(upgrade()); await later();
  expect(posts).toHaveLength(0);
});

it('a new prompt during a run: the run goes on to History', async () => {
  let answer!: (r: Response) => void;
  post = () => new Promise((r) => { answer = r; });
  await open();
  await write('hello');
  fireEvent.click(upgrade()); await later();
  await press('Start a new prompt');
  expect(box()).toHaveValue('');
  expect(box()).toHaveFocus();
  await act(async () => { answer(json(200, DONE)); }); await later();
  expect(result()).not.toHaveTextContent('a better text');
  expect(db.insert).toHaveBeenCalledTimes(1);
});

it('saves the result to the Library', async () => {
  await open();
  await write('hello there');
  fireEvent.click(upgrade()); await later();
  await press('Save to Library');
  expect(db.savePrompt.mock.calls[0].slice(1)).toEqual(['u1', 'Hello there', 'a better text']);
  expect(within(result()).getByRole('button', { name: 'In your Library' })).toBeDisabled();
});

it('switches of notes change what is used', async () => {
  localStorage.setItem('promptpro_last_project:u1', 'A');
  await open();
  await write('hello');
  fireEvent.click(screen.getByRole('switch', { name: 'Note 1' })); await later();
  fireEvent.click(upgrade()); await later();
  expect(posts[0].body.contextBlocks).toEqual([{ title: 'Note 2', content: 'fact 2' }]);
});

it('notes that could not be read are named, never left out in silence', async () => {
  await open({ library: null });
  expect(main().getByText(/Couldn’t load your notes/)).toBeInTheDocument();
  await write('hello');
  expect(main().getByText('This upgrade uses no notes.')).toBeInTheDocument();
  expect(upgrade()).toBeEnabled();
});

it('Undo loses nothing that was written since: it can be undone as well', async () => {
  await open();
  await write('the long one');
  fireEvent.click(screen.getByRole('button', { name: 'Start a new prompt' })); await later();
  await write('a new thought');
  fireEvent.click(screen.getByRole('button', { name: 'Undo' })); await later();
  expect(box()).toHaveValue('the long one');
  fireEvent.click(screen.getByRole('button', { name: 'Undo' })); await later();
  expect(box()).toHaveValue('a new thought');
});
